import { todayInNewYork } from "../../lib/today";
import type { AccountTotals } from "../../shared/account-types";
import type { AdminOverviewResponse, MetaResponse } from "../../shared/types";
import type { AccountsEnv } from "../accounts/env";
import { readTotals } from "../accounts/totals";
import { type AdminAccessEnv, verifyAdminAccess } from "../admin/access";
import { isCrossSiteMutation } from "../cross-site";
import { mapPipelineRow, mapRunRow, parseJsonObject, runPipelineById } from "../ingest/runner";
import { badRequest, jsonResponse, notFound, parseOptionalEnumParam, parseOptionalIntParam } from "./http";

export interface AdminRouteEnv extends AdminAccessEnv, Pick<AccountsEnv, "ACCOUNTS_DB"> {
  DB?: D1Database;
}

const VALID_RUN_STATUSES = new Set(["running", "succeeded", "failed", "dry_run"]);
const DEFAULT_RUNS_LIMIT = 30;
const MAX_RUNS_LIMIT = 100;

function adminMethodNotAllowed(allow: string, omitBody: boolean): Response {
  return jsonResponse(
    { error: "Method not allowed" },
    { status: 405, omitBody, cacheControl: "no-store", headers: { allow } },
  );
}

/** Null without accounts. A fault there must not hide the state of the pipelines. */
async function readAccountTotals(accounts: D1Database | undefined): Promise<AccountTotals | null> {
  if (!accounts) return null;
  return readTotals(accounts, todayInNewYork()).catch((error: unknown) => {
    console.error("Could not count the accounts", error);
    return null;
  });
}

async function handleOverview(
  db: D1Database,
  operator: { email: string; authMode: "cloudflare-access" | "local-dev" },
  accounts: AccountTotals | null,
  omitBody: boolean,
): Promise<Response> {
  const [pipelinesRes, runsRes, sourcesRes] = await Promise.all([
    db.prepare("SELECT * FROM ingestion_pipelines ORDER BY pipeline_id ASC").all<Record<string, unknown>>(),
    db
      .prepare("SELECT * FROM ingestion_runs ORDER BY started_at DESC LIMIT ?")
      .bind(DEFAULT_RUNS_LIMIT)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT source_id AS sourceId, name, source_url AS sourceUrl,
                record_count AS recordCount, retrieved_on AS retrievedOn
         FROM data_sources
         ORDER BY retrieved_on DESC, source_id ASC`,
      )
      .all<MetaResponse["sources"][number]>(),
  ]);

  const pipelines = (pipelinesRes.results ?? []).map(mapPipelineRow);
  const recentRuns = (runsRes.results ?? []).map(mapRunRow);
  const sources = sourcesRes.results ?? [];

  const payload: AdminOverviewResponse = {
    operator,
    summary: {
      totalPipelines: pipelines.length,
      enabledPipelines: pipelines.filter((p) => p.enabled).length,
      failingPipelines: pipelines.filter((p) => p.lastStatus === "failed").length,
      neverRunPipelines: pipelines.filter((p) => p.lastRunAt === null).length,
      totalSourceRecords: sources.reduce((sum, src) => sum + (src.recordCount ?? 0), 0),
    },
    pipelines,
    recentRuns,
    sources,
    accounts,
  };

  return jsonResponse(payload, { omitBody, cacheControl: "no-store" });
}

async function handleRunsList(db: D1Database, url: URL, omitBody: boolean): Promise<Response> {
  const pipelineId = url.searchParams.get("pipeline_id")?.trim() || null;
  const statusParsed = parseOptionalEnumParam(url.searchParams, "status", VALID_RUN_STATUSES);
  if (!statusParsed.ok) return badRequest(statusParsed.error, omitBody);

  const limitParsed = parseOptionalIntParam(url.searchParams, "limit", { min: 1, max: MAX_RUNS_LIMIT });
  if (!limitParsed.ok) return badRequest(limitParsed.error, omitBody);
  const limit = limitParsed.value ?? DEFAULT_RUNS_LIMIT;

  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (pipelineId) {
    clauses.push("pipeline_id = ?");
    binds.push(pipelineId);
  }
  if (statusParsed.value) {
    clauses.push("status = ?");
    binds.push(statusParsed.value);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await db
    .prepare(`SELECT * FROM ingestion_runs ${whereSql} ORDER BY started_at DESC LIMIT ?`)
    .bind(...binds, limit)
    .all<Record<string, unknown>>();

  return jsonResponse({ runs: (rows.results ?? []).map(mapRunRow) }, { omitBody, cacheControl: "no-store" });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (!text.trim()) return {};
  return parseJsonObject(text);
}

async function handleTriggerPipeline(
  db: D1Database,
  pipelineId: string,
  request: Request,
  adminEmail: string,
  fetchImpl?: typeof fetch,
): Promise<Response> {
  const body = await readJsonBody(request);
  if (body === null) return badRequest("Invalid JSON request body");
  const dryRun = body.dryRun === true;
  const run = await runPipelineById(db, pipelineId, {
    trigger: "manual",
    triggeredBy: adminEmail,
    dryRun,
    fetchImpl,
  });
  if (!run) return notFound("Pipeline not found", { pipelineId });
  return jsonResponse({ run }, { status: run.status === "failed" ? 502 : 200, cacheControl: "no-store" });
}

async function handleTogglePipeline(db: D1Database, pipelineId: string, request: Request): Promise<Response> {
  const body = await readJsonBody(request);
  if (body === null || typeof body.enabled !== "boolean") {
    return badRequest("Invalid JSON body: expected boolean 'enabled'");
  }

  const existing = await db
    .prepare("SELECT pipeline_id FROM ingestion_pipelines WHERE pipeline_id = ?")
    .bind(pipelineId)
    .first<{ pipeline_id: string }>();
  if (!existing) return notFound("Pipeline not found", { pipelineId });

  await db
    .prepare("UPDATE ingestion_pipelines SET enabled = ? WHERE pipeline_id = ?")
    .bind(body.enabled ? 1 : 0, pipelineId)
    .run();

  const updated = await db
    .prepare("SELECT * FROM ingestion_pipelines WHERE pipeline_id = ?")
    .bind(pipelineId)
    .first<Record<string, unknown>>();
  return jsonResponse({ pipeline: updated ? mapPipelineRow(updated) : null }, { cacheControl: "no-store" });
}

export async function handleAdminRoute(
  request: Request,
  env: AdminRouteEnv,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<Response> {
  const url = new URL(request.url);
  const omitBody = request.method === "HEAD";
  const auth = await verifyAdminAccess(request, env, { fetchImpl: options.fetchImpl });
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, { status: auth.status, omitBody, cacheControl: "no-store" });
  }
  if (!env.DB) {
    return jsonResponse({ error: "Database unavailable" }, { status: 503, omitBody, cacheControl: "no-store" });
  }

  const path = url.pathname;
  const isRead = request.method === "GET" || request.method === "HEAD";

  if (!isRead && isCrossSiteMutation(request)) {
    return jsonResponse({ error: "Cross-site mutation rejected" }, { status: 403, omitBody, cacheControl: "no-store" });
  }

  if (path === "/api/admin/overview") {
    if (!isRead) {
      return adminMethodNotAllowed("GET, HEAD", omitBody);
    }
    return handleOverview(
      env.DB,
      { email: auth.email, authMode: auth.authMode },
      await readAccountTotals(env.ACCOUNTS_DB),
      omitBody,
    );
  }

  if (path === "/api/admin/pipelines") {
    if (!isRead) {
      return adminMethodNotAllowed("GET, HEAD", omitBody);
    }
    const res = await env.DB.prepare("SELECT * FROM ingestion_pipelines ORDER BY pipeline_id ASC").all<
      Record<string, unknown>
    >();
    return jsonResponse({ pipelines: (res.results ?? []).map(mapPipelineRow) }, { omitBody, cacheControl: "no-store" });
  }

  if (path === "/api/admin/runs") {
    if (!isRead) {
      return adminMethodNotAllowed("GET, HEAD", omitBody);
    }
    return handleRunsList(env.DB, url, omitBody);
  }

  const runMatch = path.match(/^\/api\/admin\/pipelines\/([a-z0-9-]+)\/run$/);
  if (runMatch?.[1]) {
    if (request.method !== "POST") {
      return adminMethodNotAllowed("POST", omitBody);
    }
    return handleTriggerPipeline(env.DB, runMatch[1], request, auth.email, options.fetchImpl);
  }

  const toggleMatch = path.match(/^\/api\/admin\/pipelines\/([a-z0-9-]+)$/);
  if (toggleMatch?.[1]) {
    if (request.method !== "PATCH") {
      return adminMethodNotAllowed("PATCH", omitBody);
    }
    return handleTogglePipeline(env.DB, toggleMatch[1], request);
  }

  return notFound("Unknown admin API route", { path }, omitBody);
}
