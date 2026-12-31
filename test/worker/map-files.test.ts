import { describe, expect, it } from "vitest";
import type { Theme } from "../../src/lib/theme";
import { mapStyleUrl, TRANSIT_OVERLAY_LAYERS } from "../../src/web/map/maplibre";
import { reduceMapLoadEvent } from "../../src/web/map/useMap";
import { handleMapRoute, serveMapFile } from "../../src/worker/map/files";

function createFakeR2Bucket(entries: Record<string, Uint8Array>): R2Bucket {
  const store = new Map(Object.entries(entries));

  function makeObject(key: string, data: Uint8Array): R2ObjectBody {
    return {
      key,
      size: data.byteLength,
      httpEtag: `"etag-${key}"`,
      httpMetadata: {},
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(data);
          controller.close();
        },
      }),
    } as unknown as R2ObjectBody;
  }

  return {
    async head(key: string) {
      const data = store.get(key);
      if (!data) return null;
      return { key, size: data.byteLength, httpEtag: `"etag-${key}"`, httpMetadata: {} } as unknown as R2Object;
    },
    async get(key: string, options?: R2GetOptions) {
      const data = store.get(key);
      if (!data) return null;
      const range = options?.range as { offset?: number; length?: number } | undefined;
      if (range && typeof range.offset === "number" && typeof range.length === "number") {
        const slice = data.slice(range.offset, range.offset + range.length);
        return makeObject(key, slice);
      }
      return makeObject(key, data);
    },
  } as unknown as R2Bucket;
}

describe("serveMapFile and handleMapRoute (/map/* R2 byte-range server)", () => {
  const tileBytes = new Uint8Array(4096);
  for (let i = 0; i < tileBytes.length; i += 1) {
    tileBytes[i] = i % 256;
  }
  const bucket = createFakeR2Bucket({
    "nyc.pmtiles": tileBytes,
    "styles/light.json": new TextEncoder().encode('{"version":8}'),
    "fonts/Inter Tight Regular/0-255.pbf": new Uint8Array([1, 2, 3, 4]),
  });

  it("returns 200 for full GET and HEAD requests with Accept-Ranges and Content-Length", async () => {
    const getRes = await serveMapFile(new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles"), bucket);
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("accept-ranges")).toBe("bytes");
    expect(getRes.headers.get("content-length")).toBe("4096");
    expect((await getRes.arrayBuffer()).byteLength).toBe(4096);

    const headRes = await serveMapFile(
      new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles", { method: "HEAD" }),
      bucket,
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get("content-length")).toBe("4096");
    expect(await headRes.text()).toBe("");
  });

  it("returns 206 Partial Content with exact 1,024 bytes and Content-Range for Range: bytes=0-1023", async () => {
    const res = await serveMapFile(
      new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles", {
        headers: { range: "bytes=0-1023" },
      }),
      bucket,
    );
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1023/4096");
    expect(res.headers.get("content-length")).toBe("1024");
    const body = new Uint8Array(await res.arrayBuffer());
    expect(body.byteLength).toBe(1024);
    expect(body[0]).toBe(0);
    expect(body[1023]).toBe(1023 % 256);
  });

  it("serves suffix and open-ended byte ranges with 206 Partial Content", async () => {
    const suffixRes = await serveMapFile(
      new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles", {
        headers: { range: "bytes=-100" },
      }),
      bucket,
    );
    expect(suffixRes.status).toBe(206);
    expect(suffixRes.headers.get("content-range")).toBe("bytes 3996-4095/4096");
    expect((await suffixRes.arrayBuffer()).byteLength).toBe(100);

    const openRes = await serveMapFile(
      new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles", {
        headers: { range: "bytes=4000-" },
      }),
      bucket,
    );
    expect(openRes.status).toBe(206);
    expect(openRes.headers.get("content-range")).toBe("bytes 4000-4095/4096");
    expect((await openRes.arrayBuffer()).byteLength).toBe(96);
  });

  it("returns 416 Range Not Satisfiable with total file size when Range is past EOF", async () => {
    const res = await serveMapFile(
      new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles", {
        headers: { range: "bytes=5000-6000" },
      }),
      bucket,
    );
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */4096");
  });

  it("returns 404 for missing objects, 405 for POST, and 503 when MAP bucket is unbound", async () => {
    const missing = await serveMapFile(new Request("https://nyc-rentals.laudebugs.me/map/missing.pmtiles"), bucket);
    expect(missing.status).toBe(404);

    const post = await serveMapFile(
      new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles", { method: "POST" }),
      bucket,
    );
    expect(post.status).toBe(405);
    expect(post.headers.get("allow")).toBe("GET, HEAD");

    const unbound = await serveMapFile(new Request("https://nyc-rentals.laudebugs.me/map/nyc.pmtiles"), undefined);
    expect(unbound.status).toBe(503);
  });

  it.each([
    "/map/../secret",
    "/map/a/./b",
    "/map/%2e%2e/secret",
    "/map/%2e/file",
    "/map/a\\b",
    "/map/a%5cb",
    "/map/a%00b",
    "/map/",
  ])("rejects path traversal or invalid path %s with 400 via handleMapRoute", async (badPath) => {
    // Plain Request-like object avoids Node WHATWG URL dot-segment normalization before reaching the router.
    const rawRequest = {
      method: "GET",
      url: `https://nyc-rentals.laudebugs.me${badPath}`,
      headers: new Headers(),
    } as Request;
    const responsePromise = handleMapRoute(rawRequest, { MAP: bucket });
    expect(responsePromise).not.toBeNull();
    const res = await responsePromise;
    expect(res?.status).toBe(400);
  });

  it("allows dots inside file names and encoded spaces in font folders", async () => {
    const res = await serveMapFile(
      new Request("https://nyc-rentals.laudebugs.me/map/fonts/Inter%20Tight%20Regular/0-255.pbf"),
      bucket,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-protobuf");
  });

  it("returns null from handleMapRoute for non-map paths", () => {
    expect(handleMapRoute(new Request("https://nyc-rentals.laudebugs.me/api/health"), { MAP: bucket })).toBeNull();
  });
});

describe("MapLibre style URL and pre-load error state transitions", () => {
  it.each<[Theme, boolean, string]>([
    [{ look: "light", hasMoreContrast: false }, true, "/map/styles/light.json"],
    [{ look: "dark", hasMoreContrast: false }, false, "/map/styles/dark.json"],
    [{ look: "auto", hasMoreContrast: false }, true, "/map/styles/dark.json"],
    [{ look: "auto", hasMoreContrast: true }, false, "/map/styles/light-contrast.json"],
  ])("resolves style URL for %o (prefersDark=%s) -> %s", (theme, prefersDark, expected) => {
    expect(mapStyleUrl(theme, prefersDark)).toBe(expected);
  });

  it("shows fallback error on pre-load tile error, clears it on load, and ignores post-load tile errors", () => {
    expect(Object.keys(TRANSIT_OVERLAY_LAYERS)).toEqual(["subway", "bus", "rail", "ferry", "citibike"]);

    const initial = { loaded: false, loadError: null };
    const errored = reduceMapLoadEvent(initial, "error");
    expect(errored.loaded).toBe(false);
    expect(errored.loadError).toBeTruthy();

    const loaded = reduceMapLoadEvent(errored, "load");
    expect(loaded).toEqual({ loaded: true, loadError: null });

    const postLoadError = reduceMapLoadEvent(loaded, "error");
    expect(postLoadError).toEqual({ loaded: true, loadError: null });
  });
});
