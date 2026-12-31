export interface ApiEnv {
  DB: D1Database;
}

interface JsonResponseOptions {
  status?: number;
  omitBody?: boolean;
  headers?: Record<string, string>;
}

function jsonResponse(payload: unknown, options: JsonResponseOptions = {}): Response {
  const { status = 200, omitBody = false, headers = {} } = options;
  return new Response(omitBody ? null : JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

/**
 * Handles `/api/*` routes before TanStack Start so unknown API paths never fall through to HTML.
 * Returns `null` for non-API requests so the SSR router can serve them.
 */
export function handleApiRoute(request: Request, _env: ApiEnv): Response | null {
  const { pathname } = new URL(request.url);
  const isApiPath = pathname === "/api" || pathname.startsWith("/api/");
  if (!isApiPath) {
    return null;
  }

  const omitBody = request.method === "HEAD";
  if (pathname === "/api/health") {
    if (request.method === "GET" || omitBody) {
      return jsonResponse({ ok: true, service: "nyc-rentals" }, { status: 200, omitBody });
    }
    return jsonResponse(
      { error: "Method not allowed", path: pathname },
      { status: 405, headers: { allow: "GET, HEAD" } },
    );
  }

  return jsonResponse({ error: "Not found", path: pathname }, { status: 404, omitBody });
}
