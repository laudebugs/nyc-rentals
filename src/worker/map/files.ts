const MAP_PREFIX = "/map/";

export interface MapEnv {
  MAP?: R2Bucket;
}

const CONTENT_TYPES: Record<string, string> = {
  ".pmtiles": "application/octet-stream",
  ".pbf": "application/x-protobuf",
  ".json": "application/json; charset=utf-8",
  ".geojson": "application/geo+json; charset=utf-8",
};

const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
const STYLE_CACHE = "public, max-age=300";

function contentTypeForKey(key: string): string {
  const lower = key.toLowerCase();
  for (const [ext, type] of Object.entries(CONTENT_TYPES)) {
    if (lower.endsWith(ext)) return type;
  }
  return "application/octet-stream";
}

function cacheControlForKey(key: string): string {
  if (key.startsWith("styles/") || key.startsWith("transit/")) {
    return STYLE_CACHE;
  }
  return IMMUTABLE_CACHE;
}

// Intentionally avoids `new URL(url).pathname` so raw `.` and `..` segments reach `parseMapKey` unnormalized.
function extractRawPathname(url: string): string {
  const withoutOrigin = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, "");
  const queryOrHash = withoutOrigin.search(/[?#]/);
  return queryOrHash === -1 ? withoutOrigin : withoutOrigin.slice(0, queryOrHash);
}

/**
 * Validates and extracts the R2 object key from a `/map/<key>` pathname.
 * Rejects empty keys, backslashes, NUL bytes (raw or percent-encoded), malformed
 * percent-encoding, and any segment equal to `.` or `..` while allowing dots inside file names.
 */
function parseMapKey(pathname: string): string | null {
  if (!pathname.startsWith(MAP_PREFIX)) return null;
  const rawKey = pathname.slice(MAP_PREFIX.length);
  if (!rawKey || rawKey.includes("\\") || rawKey.includes("\0")) return null;

  const rawSegments = rawKey.split("/");
  const decodedSegments: string[] = [];
  for (const segment of rawSegments) {
    if (!segment) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (
      !decoded ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      decoded.includes("\0")
    ) {
      return null;
    }
    decodedSegments.push(decoded);
  }
  return decodedSegments.join("/");
}

interface ParsedRange {
  start: number;
  end: number;
}

/**
 * Parses a single HTTP `Range: bytes=...` header against `totalSize`.
 * Returns `null` when the range is malformed or out of bounds (caller replies `416`).
 */
function parseByteRange(rangeHeader: string, totalSize: number): ParsedRange | null {
  if (totalSize <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;

  if (!startStr) {
    const suffixLength = Number(endStr);
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) return null;
    const start = Math.max(0, totalSize - suffixLength);
    return { start, end: totalSize - 1 };
  }

  const start = Number(startStr);
  if (!Number.isInteger(start) || start < 0 || start >= totalSize) return null;

  if (!endStr) {
    return { start, end: totalSize - 1 };
  }

  const end = Math.min(Number(endStr), totalSize - 1);
  if (!Number.isInteger(end) || end < start) return null;
  return { start, end };
}

function baseHeaders(key: string, object: R2Object): Headers {
  const headers = new Headers();
  headers.set("content-type", object.httpMetadata?.contentType ?? contentTypeForKey(key));
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", cacheControlForKey(key));
  if (object.httpEtag) {
    headers.set("etag", object.httpEtag);
  }
  return headers;
}

function jsonError(error: string, status: number, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

/**
 * Serves self-hosted map assets (`/map/*`) from R2 with `206` byte-range support,
 * `416` out-of-range responses, and path-traversal protection.
 */
export async function serveMapFile(request: Request, bucket: R2Bucket | undefined): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return jsonError("Method not allowed", 405, { allow: "GET, HEAD" });
  }

  const key = parseMapKey(extractRawPathname(request.url));
  if (!key) {
    return jsonError("Invalid map asset path", 400);
  }
  if (!bucket) {
    return jsonError("Map storage is not configured", 503);
  }

  const isHead = request.method === "HEAD";
  const rangeHeader = request.headers.get("range");

  if (isHead) {
    const headObj = await bucket.head(key);
    if (!headObj) {
      return jsonError("Not found", 404);
    }
    const headers = baseHeaders(key, headObj);
    headers.set("content-length", String(headObj.size));
    return new Response(null, { status: 200, headers });
  }

  if (rangeHeader) {
    const headObj = await bucket.head(key);
    if (!headObj) {
      return jsonError("Not found", 404);
    }
    const parsed = parseByteRange(rangeHeader, headObj.size);
    if (!parsed) {
      return new Response(null, {
        status: 416,
        headers: {
          "content-range": `bytes */${headObj.size}`,
          "accept-ranges": "bytes",
        },
      });
    }
    const length = parsed.end - parsed.start + 1;
    const bodyObj = await bucket.get(key, { range: { offset: parsed.start, length } });
    if (!bodyObj) {
      return jsonError("Not found", 404);
    }
    const headers = baseHeaders(key, bodyObj);
    headers.set("content-range", `bytes ${parsed.start}-${parsed.end}/${headObj.size}`);
    headers.set("content-length", String(length));
    return new Response(bodyObj.body, { status: 206, headers });
  }

  const fullObj = await bucket.get(key);
  if (!fullObj) {
    return jsonError("Not found", 404);
  }
  const headers = baseHeaders(key, fullObj);
  headers.set("content-length", String(fullObj.size));
  return new Response(fullObj.body, { status: 200, headers });
}

/**
 * Mounts `/map/*` ahead of the SPA router using the raw pathname so traversal attempts
 * like `/map/../secret` are rejected with `400` instead of falling through to HTML.
 */
export function handleMapRoute(request: Request, env: MapEnv): Promise<Response> | null {
  if (!extractRawPathname(request.url).startsWith(MAP_PREFIX)) {
    return null;
  }
  return serveMapFile(request, env.MAP);
}
