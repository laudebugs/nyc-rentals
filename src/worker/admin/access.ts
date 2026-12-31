import { bindSafeFetch, type StandaloneFetch } from "../ingest/pipeline-helpers";

export interface AdminAccessEnv {
  CF_ACCESS_TEAM_DOMAIN?: string;
  CF_ACCESS_AUD?: string;
}

export type AccessResult =
  | { ok: true; email: string; authMode: "cloudflare-access" | "local-dev" }
  | { ok: false; status: 401 | 403; error: string };

type AccessJwk = JsonWebKey & { kid?: string };

interface JwkCacheEntry {
  keys: AccessJwk[];
  expiresAtMs: number;
}

const JWKS_TTL_MS = 10 * 60 * 1000;
const JWKS_FETCH_TIMEOUT_MS = 5_000;
const jwksCache = new Map<string, JwkCacheEntry>();

function isLocalhostRequest(request: Request): boolean {
  try {
    const hostname = new URL(request.url).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

function decodeBase64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeJwtPart<T>(segment: string): T | null {
  try {
    const bytes = decodeBase64UrlToBytes(segment);
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

function extractAccessJwt(request: Request): string | null {
  const headerToken = request.headers.get("cf-access-jwt-assertion")?.trim();
  if (headerToken) return headerToken;
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("CF_Authorization=")) {
      const val = trimmed.slice("CF_Authorization=".length).trim();
      if (val) return decodeURIComponent(val);
    }
  }
  return null;
}

async function loadJwks(teamDomain: string, fetchImpl: StandaloneFetch, forceRefresh = false): Promise<AccessJwk[]> {
  const normalizedDomain = teamDomain.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const now = Date.now();
  const cached = jwksCache.get(normalizedDomain);
  if (!forceRefresh && cached && cached.expiresAtMs > now) return cached.keys;

  const response = await fetchImpl(`https://${normalizedDomain}/cdn-cgi/access/certs`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Cloudflare Access JWKS (HTTP ${response.status})`);
  }
  const body = (await response.json()) as { keys?: AccessJwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  jwksCache.set(normalizedDomain, { keys, expiresAtMs: now + JWKS_TTL_MS });
  return keys;
}

async function verifyRs256Signature(
  signingInput: string,
  signatureBytes: Uint8Array<ArrayBuffer>,
  jwk: AccessJwk,
): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, [
      "verify",
    ]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signatureBytes, new TextEncoder().encode(signingInput));
  } catch {
    return false;
  }
}

interface AccessJwtHeader {
  alg?: string;
  kid?: string;
}

interface AccessJwtPayload {
  aud?: string | string[];
  iss?: string;
  exp?: number;
  nbf?: number;
  email?: string;
  sub?: string;
}

function validateClaims(
  payload: AccessJwtPayload,
  expectedAud: string,
  expectedIssuer: string,
  nowMs: number,
): string | null {
  const audList = Array.isArray(payload.aud) ? payload.aud : typeof payload.aud === "string" ? [payload.aud] : [];
  if (!audList.includes(expectedAud)) return "Cloudflare Access token audience mismatch";
  if (typeof payload.iss === "string" && payload.iss.replace(/\/+$/, "") !== expectedIssuer) {
    return "Cloudflare Access token issuer mismatch";
  }
  if (typeof payload.nbf === "number" && payload.nbf * 1000 > nowMs) {
    return "Cloudflare Access token is not yet valid";
  }
  if (typeof payload.exp !== "number" || payload.exp * 1000 <= nowMs) {
    return "Cloudflare Access token has expired";
  }
  return null;
}

function selectCandidateKeys(keys: AccessJwk[], kid: string | undefined): AccessJwk[] {
  return kid ? keys.filter((k) => k.kid === kid) : keys;
}

export async function verifyAdminAccess(
  request: Request,
  env: AdminAccessEnv,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<AccessResult> {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  const expectedAud = env.CF_ACCESS_AUD?.trim();
  const nowMs = options.nowMs ?? Date.now();
  const fetchImpl = bindSafeFetch(options.fetchImpl);

  if (!teamDomain || !expectedAud) {
    if (isLocalhostRequest(request)) {
      return { ok: true, email: "local-dev@localhost", authMode: "local-dev" };
    }
    return {
      ok: false,
      status: 401,
      error: "Cloudflare Access is not configured (set CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD)",
    };
  }

  const token = extractAccessJwt(request);
  if (!token) {
    return { ok: false, status: 401, error: "Missing Cloudflare Access authentication token" };
  }

  const parts = token.split(".");
  if (parts.length !== 3) {
    return { ok: false, status: 403, error: "Malformed Cloudflare Access token" };
  }
  const [headerSeg, payloadSeg, signatureSeg] = parts as [string, string, string];
  const header = decodeJwtPart<AccessJwtHeader>(headerSeg);
  const payload = decodeJwtPart<AccessJwtPayload>(payloadSeg);
  if (!header || !payload) {
    return { ok: false, status: 403, error: "Malformed Cloudflare Access token payload" };
  }
  if (header.alg !== "RS256") {
    return { ok: false, status: 403, error: "Unsupported Cloudflare Access token algorithm" };
  }

  const claimError = validateClaims(payload, expectedAud, `https://${teamDomain}`, nowMs);
  if (claimError) {
    return { ok: false, status: 403, error: claimError };
  }

  let signatureBytes: Uint8Array<ArrayBuffer>;
  try {
    signatureBytes = decodeBase64UrlToBytes(signatureSeg);
  } catch {
    return { ok: false, status: 403, error: "Malformed Cloudflare Access token signature" };
  }

  let keys: AccessJwk[];
  try {
    keys = await loadJwks(teamDomain, fetchImpl);
  } catch (err) {
    return {
      ok: false,
      status: 403,
      error: err instanceof Error ? err.message : "Failed to load Cloudflare Access keys",
    };
  }

  let candidates = selectCandidateKeys(keys, header.kid);
  if (candidates.length === 0 && header.kid) {
    try {
      keys = await loadJwks(teamDomain, fetchImpl, true);
      candidates = selectCandidateKeys(keys, header.kid);
    } catch {
      candidates = [];
    }
  }

  const signingInput = `${headerSeg}.${payloadSeg}`;
  for (const jwk of candidates) {
    if (await verifyRs256Signature(signingInput, signatureBytes, jwk)) {
      const email =
        payload.email || request.headers.get("cf-access-authenticated-user-email") || payload.sub || "admin";
      return { ok: true, email, authMode: "cloudflare-access" };
    }
  }

  return { ok: false, status: 403, error: "Invalid Cloudflare Access token signature" };
}
