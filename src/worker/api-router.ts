export interface ApiEnv {
  DB: D1Database;
}

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function jsonResponse(payload: unknown, status = 200, isHead = false): Response {
  return new Response(isHead ? null : JSON.stringify(payload), {
    status,
    headers: JSON_HEADERS,
  });
}

/**
 * Handles `/api/*` routes before TanStack Start so unknown API paths never fall through to HTML.
 * Returns `null` for non-API requests so the SSR router can serve them.
 */
export function handleApiRoute(request: Request, _env: ApiEnv): Response | null {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith("/api/") && pathname !== "/api") {
    return null;
  }

  const isHead = request.method === "HEAD";
  if (pathname === "/api/health" && (request.method === "GET" || isHead)) {
    return jsonResponse({ ok: true, service: "nyc-rentals" }, 200, isHead);
  }

  return jsonResponse({ error: "Not found", path: pathname }, 404, isHead);
}
