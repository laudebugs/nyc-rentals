import { handleAffordable } from "./api/affordable";
import { handleAreaListings } from "./api/area-listings";
import { handleBuildingDetail } from "./api/building-detail";
import { jsonResponse, methodNotAllowed, notFound } from "./api/http";
import { handleListManagers, handleManagerDetail } from "./api/managers";
import { handleSearchBuildings } from "./api/search-buildings";
import { handleMeta, handleTransit } from "./api/transit";

export interface ApiEnv {
  DB: D1Database;
}

/**
 * Handles `/api/*` routes before TanStack Start so unknown API paths never fall through to HTML.
 * Returns `null` for non-API requests so the SSR router can serve them.
 */
export function handleApiRoute(request: Request, env: ApiEnv): Response | Promise<Response> | null {
  const { pathname } = new URL(request.url);
  const isApiPath = pathname === "/api" || pathname.startsWith("/api/");
  if (!isApiPath) {
    return null;
  }

  const omitBody = request.method === "HEAD";
  const isRead = request.method === "GET" || omitBody;

  if (pathname === "/api/health") {
    if (!isRead) return methodNotAllowed(pathname);
    return jsonResponse({ ok: true, service: "nyc-rentals" }, { status: 200, omitBody, cacheControl: "no-store" });
  }

  if (pathname === "/api/buildings") {
    if (!isRead) return methodNotAllowed(pathname);
    return handleSearchBuildings(request, env.DB, omitBody);
  }

  if (pathname.startsWith("/api/buildings/")) {
    if (!isRead) return methodNotAllowed(pathname);
    const bbl = decodeURIComponent(pathname.slice("/api/buildings/".length));
    return handleBuildingDetail(bbl, env.DB, omitBody);
  }

  if (pathname === "/api/managers") {
    if (!isRead) return methodNotAllowed(pathname);
    return handleListManagers(env.DB, omitBody);
  }

  if (pathname.startsWith("/api/managers/")) {
    if (!isRead) return methodNotAllowed(pathname);
    const slug = decodeURIComponent(pathname.slice("/api/managers/".length));
    return handleManagerDetail(slug, env.DB, omitBody);
  }

  if (pathname === "/api/listings/area") {
    if (!isRead) return methodNotAllowed(pathname);
    return handleAreaListings(request, env.DB, omitBody);
  }

  if (pathname === "/api/affordable") {
    if (!isRead) return methodNotAllowed(pathname);
    return handleAffordable(request, env.DB, omitBody);
  }

  if (pathname === "/api/transit") {
    if (!isRead) return methodNotAllowed(pathname);
    return handleTransit(request, env.DB, omitBody);
  }

  if (pathname === "/api/meta") {
    if (!isRead) return methodNotAllowed(pathname);
    return handleMeta(env.DB, omitBody);
  }

  return notFound("Not found", { path: pathname });
}
