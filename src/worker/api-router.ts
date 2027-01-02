import type { AccountsEnv } from "./accounts/env";
import { handleAccountRoute } from "./accounts/route";
import type { AdminAccessEnv } from "./admin/access";
import { handleAdminRoute } from "./api/admin";
import { handleAffordable } from "./api/affordable";
import { handleAreaListings } from "./api/area-listings";
import { handleBuildingDetail } from "./api/building-detail";
import { badRequest, jsonResponse, methodNotAllowed, notFound } from "./api/http";
import { handleListManagers, handleManagerDetail } from "./api/managers";
import { handleSearchBuildings } from "./api/search-buildings";
import { handleSuggest } from "./api/suggest";
import { handleMeta, handleTransit } from "./api/transit";

export interface ApiEnv extends AdminAccessEnv, AccountsEnv {
  DB: D1Database;
}

function decodePathParam(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

const ACCOUNT_PATH = /^\/api\/(account(\/.*)?|auth\/.+|email\/stop)$/;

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

  const isHead = request.method === "HEAD";
  const isRead = request.method === "GET" || isHead;

  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
    return handleAdminRoute(request, env);
  }

  if (ACCOUNT_PATH.test(pathname)) return handleAccountRoute(request, env);

  if (pathname === "/api/health") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return jsonResponse(
      { ok: true, service: "nyc-rentals" },
      { status: 200, omitBody: isHead, cacheControl: "no-store" },
    );
  }

  if (pathname === "/api/buildings") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return handleSearchBuildings(request, env.DB, isHead);
  }

  if (pathname.startsWith("/api/buildings/")) {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    const bbl = decodePathParam(pathname.slice("/api/buildings/".length));
    if (bbl === null) return badRequest("Invalid URL encoding in BBL parameter", isHead);
    return handleBuildingDetail(bbl, env.DB, isHead);
  }

  if (pathname === "/api/managers") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return handleListManagers(env.DB, isHead);
  }

  if (pathname.startsWith("/api/managers/")) {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    const slug = decodePathParam(pathname.slice("/api/managers/".length));
    if (slug === null) return badRequest("Invalid URL encoding in manager slug", isHead);
    return handleManagerDetail(slug, env.DB, isHead);
  }

  if (pathname === "/api/listings/area") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return handleAreaListings(request, env.DB, isHead);
  }

  if (pathname === "/api/affordable") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return handleAffordable(request, env.DB, isHead);
  }

  if (pathname === "/api/suggest") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return handleSuggest(request, env.DB, isHead);
  }

  if (pathname === "/api/transit") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return handleTransit(request, env.DB, isHead);
  }

  if (pathname === "/api/meta") {
    if (!isRead) return methodNotAllowed(pathname, isHead);
    return handleMeta(env.DB, isHead);
  }

  return notFound("Not found", { path: pathname }, isHead);
}
