import startEntry from "@tanstack/react-start/server-entry";
import { type ApiEnv, handleApiRoute } from "./worker/api-router";

export interface Env extends ApiEnv {}

/**
 * Cloudflare Worker entrypoint: handles `/api/*` directly, then delegates page requests to TanStack Start.
 * Self-hosted `/map/*` R2 byte-range routes mount ahead of Start once the map bucket is bound.
 */
export default {
  fetch(request, env) {
    return handleApiRoute(request, env) ?? startEntry.fetch(request);
  },
} satisfies ExportedHandler<Env>;
