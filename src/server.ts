import startEntry from "@tanstack/react-start/server-entry";
import { todayInNewYork } from "./lib/today";
import { runDailyAlerts } from "./worker/accounts/daily-job";
import { readMailer } from "./worker/accounts/env";
import { type ApiEnv, handleApiRoute } from "./worker/api-router";
import { runDuePipelines } from "./worker/ingest/runner";
import { handleMapRoute, type MapEnv } from "./worker/map/files";
import { withCommonHeaders } from "./worker/response-headers";
import { handleSitemapRoute } from "./worker/sitemaps";
import { type LimitEnv, refuseTooMany } from "./worker/visitor-limits";

export interface Env extends ApiEnv, MapEnv, LimitEnv {}

/** The entry in `wrangler.jsonc` that reads the sources. The other one sends the alerts, hours later. */
const PIPELINES_CRON = "0 7 * * *";

async function runAlerts(env: Env): Promise<void> {
  if (!env.ACCOUNTS_DB) return;
  const today = todayInNewYork();
  await runDailyAlerts({ db: env.DB, accounts: env.ACCOUNTS_DB, mailer: readMailer(env), today });
}

const answer = (request: Request, env: Env): Response | Promise<Response> =>
  handleMapRoute(request, env) ??
  handleApiRoute(request, env) ??
  handleSitemapRoute(request, env) ??
  startEntry.fetch(request);

/**
 * Cloudflare Worker entrypoint: holds back visitors who ask too often, serves `/map/*` R2 byte-range assets, `/api/*`
 * and the sitemaps directly, delegates page requests to TanStack Start, and on Cron Triggers runs due ingestion
 * pipelines and the daily alerts.
 */
export default {
  async fetch(request, env) {
    const response = (await refuseTooMany(request, env)) ?? (await answer(request, env));
    return withCommonHeaders(request, response);
  },
  scheduled({ cron }, env, ctx) {
    ctx.waitUntil(cron === PIPELINES_CRON ? runDuePipelines(env.DB) : runAlerts(env));
  },
} satisfies ExportedHandler<Env>;
