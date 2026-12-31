import startEntry from "@tanstack/react-start/server-entry";
import { type ApiEnv, handleApiRoute } from "./worker/api-router";
import { runDuePipelines } from "./worker/ingest/runner";
import { handleMapRoute, type MapEnv } from "./worker/map/files";
import { withCommonHeaders } from "./worker/response-headers";
import { handleSitemapRoute } from "./worker/sitemaps";
import { type LimitEnv, refuseTooMany } from "./worker/visitor-limits";

export interface Env extends ApiEnv, MapEnv, LimitEnv {}

const answer = (request: Request, env: Env): Response | Promise<Response> =>
  handleMapRoute(request, env) ??
  handleApiRoute(request, env) ??
  handleSitemapRoute(request, env) ??
  startEntry.fetch(request);

/**
 * Cloudflare Worker entrypoint: holds back visitors who ask too often, serves `/map/*` R2 byte-range assets, `/api/*`
 * and the sitemaps directly, delegates page requests to TanStack Start, and runs due ingestion pipelines on Cron
 * Triggers.
 */
export default {
  async fetch(request, env) {
    const response = (await refuseTooMany(request, env)) ?? (await answer(request, env));
    return withCommonHeaders(request, response);
  },
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(runDuePipelines(env.DB));
  },
} satisfies ExportedHandler<Env>;
