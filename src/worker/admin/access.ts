export interface AdminAccessEnv {
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
}

export type AdminAccessResult =
  | { ok: true; email: string; authMode: "cloudflare-access" | "local-dev" }
  | { ok: false; status: 401 | 403; error: string };

interface JwkCacheEntry {
  keys: JsonWebKey[];
  expiresAt: number;
}

const JWKS_TTL_MS = 10 * 60 * 1000;
const jwksCache = new Map<string, JwkCacheEntry>();

function decodeBase64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const text = new TextDecoder().decode(decodeBase64UrlToBytes(segment));
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function readAccessJwt(request: Request): string | null {
  const headerToken = request.headers.get("cf-access-jwt-assertion")?.trim();
  if (headerToken) return headerToken;

  const cookieHeader = request.headers.get("cookie") ?? "";
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === "CF_Authorization") {
      const value = rest.join("=").trim();
      if (value) return value;
    }
  }
  return null;
}

function normalizeTeamDomain(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  return cleaned.includes(".") ? cleaned : `${cleaned}.cloudflareaccess.com`;
}

async function loadJwks(teamDomain: string, fetchImpl: typeof fetch, nowMs: number): Promise<JsonWebKey[]> {
  const cached = jwksCache.get(teamDomain);
  if (cached && cached.expiresAt > nowMs) {
    return cached.keys;
  }
  const res = await fetchImpl(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) {
    throw new Error(`Cloudflare Access JWKS fetch failed (${res.status})`);
  }
  const body = (await res.json()) as { keys?: JsonWebKey[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache.set(teamDomain, { keys, expiresAt: nowMs + JWKS_TTL_MS });
  return keys;
}

function audienceMatches(aud: unknown, expectedAud: string): boolean {
  if (typeof aud === "string") return aud === expectedAud;
  if (Array.isArray(aud)) return aud.includes(expectedAud);
  return false;
}

function isLocalhostRequest(request: Request): boolean {
  const { hostname } = new URL(request.url);
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/**
 * Verifies Cloudflare Access authentication (`Cf-Access-Jwt-Assertion` RS256 JWT + AUD + expiry).
 * Fails closed on non-localhost hosts when `CF_ACCESS_TEAM_DOMAIN` or `CF_ACCESS_AUD` is unset.
 */
export async function verifyAdminAccess(
  request: Request,
  env: AdminAccessEnv,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<AdminAccessResult> {
  const teamDomainRaw = env.CF_ACCESS_TEAM_DOMAIN?.trim();
  const expectedAud = env.CF_ACCESS_AUD?.trim();
  const nowMs = options.nowMs ?? Date.now();

  if (!teamDomainRaw || !expectedAud) {
    if (isLocalhostRequest(request)) {
      return { ok: true, email: "local-dev@localhost", authMode: "local-dev" };
    }
    return {
      ok: false,
      status: 401,
      error: "Cloudflare Access is not configured on this host",
    };
  }

  const token = readAccessJwt(request);
  if (!token) {
    return { ok: false, status: 401, error: "Cloudflare Access authentication required" };
  }

  const segments = token.split(".");
  if (segments.length !== 3) {
    return { ok: false, status: 403, error: "Malformed Cloudflare Access token" };
  }

  const [headerSeg, payloadSeg, signatureSeg] = segments as [string, string, string];
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{ aud?: unknown; exp?: number; email?: string; sub?: string }>(payloadSeg);
  if (!header || !payload || header.alg !== "RS256") {
    return { ok: false, status: 403, error: "Unsupported or unreadable Cloudflare Access token" };
  }

  if (!audienceMatches(payload.aud, expectedAud)) {
    return { ok: false, status: 403, error: "Cloudflare Access audience mismatch" };
  }
  if (typeof payload.exp !== "number" || payload.exp * 1000 <= nowMs) {
    return { ok: false, status: 403, error: "Cloudflare Access token has expired" };
  }

  const teamDomain = normalizeTeamDomain(teamDomainRaw);
  let keys: JsonWebKey[];
  try {
    keys = await loadJwks(teamDomain, options.fetchImpl ?? fetch, nowMs);
  } catch {
    return { ok: false, status: 403, error: "Unable to verify Cloudflare Access signing keys" };
  }

  const candidates = header.kid ? keys.filter((k) => (k as { kid?: string }).kid === header.kid) : keys;
  const signingInput = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
  const signatureBytes = decodeBase64UrlToBytes(signatureSeg);

  for (const jwk of candidates) {
    try {
      const cryptoKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
        false,
        ["verify"],
      );
      const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signatureBytes, signingInput);
      if (valid) {
        return {
          ok: true,
          email: payload.email ?? payload.sub ?? "authenticated-admin",
          authMode: "cloudflare-access",
        };
      }
    } catch {
      // Try next JWK candidate if import/verify fails for this key.
    }
  }

  return { ok: false, status: 403, error: "Invalid Cloudflare Access token signature" };
}
