import startEntry from "@tanstack/react-start/server-entry";
import { type ApiEnv, handleApiRoute } from "./worker/api-router";
import { handleMapRoute, type MapEnv } from "./worker/map/files";

export interface Env extends ApiEnv, MapEnv {}

/**
 * Cloudflare Worker entrypoint: serves `/map/*` R2 byte-range assets and `/api/*` directly,
 * then delegates page requests to TanStack Start.
 */
export default {
  fetch(request, env) {
    return handleMapRoute(request, env) ?? handleApiRoute(request, env) ?? startEntry.fetch(request);
  },
} satisfies ExportedHandler<Env>;
