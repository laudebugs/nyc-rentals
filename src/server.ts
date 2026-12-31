import startEntry from "@tanstack/react-start/server-entry";
import { type ApiEnv, handleApiRoute } from "./worker/api-router";
import { runDuePipelines } from "./worker/ingest/runner";
import { handleMapRoute, type MapEnv } from "./worker/map/files";
import { handleSitemapRoute } from "./worker/sitemaps";

export interface Env extends ApiEnv, MapEnv {}

/**
 * Cloudflare Worker entrypoint: serves `/map/*` R2 byte-range assets, `/api/*` and the sitemaps directly,
 * delegates page requests to TanStack Start, and runs due ingestion pipelines on Cron Triggers.
 */
export default {
  fetch(request, env) {
    return (
      handleMapRoute(request, env) ??
      handleApiRoute(request, env) ??
      handleSitemapRoute(request, env) ??
      startEntry.fetch(request)
    );
  },
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(runDuePipelines(env.DB));
  },
} satisfies ExportedHandler<Env>;
