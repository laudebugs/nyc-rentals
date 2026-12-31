import type { AdminOverviewResponse } from "../../shared/types";
import { type AdminAccessEnv, verifyAdminAccess } from "../admin/access";
import { mapPipelineRow, mapRunRow, runPipelineById } from "../ingest/runner";
import { badRequest, jsonResponse, notFound, parseOptionalIntParam } from "./http";
import { nullableString } from "./query-helpers";

export interface AdminRouteEnv extends AdminAccessEnv {
  DB: D1Database;
}

const MAX_RUNS_LIMIT = 100;
const DEFAULT_RUNS_LIMIT = 30;

async function handleOverview(
  db: D1Database,
  operator: { email: string; authMode: "cloudflare-access" | "local-dev" },
  omitBody: boolean,
): Promise<Response> {
  const [pipelineRows, runRows, sourceRows] = await Promise.all([
    db.prepare("SELECT * FROM ingestion_pipelines ORDER BY pipeline_id ASC").all<Record<string, unknown>>(),
    db.prepare("SELECT * FROM ingestion_runs ORDER BY started_at DESC LIMIT 30").all<Record<string, unknown>>(),
    db.prepare("SELECT * FROM data_sources ORDER BY source_id ASC").all<Record<string, unknown>>(),
  ]);

  const pipelines = (pipelineRows.results ?? []).map(mapPipelineRow);
  const recentRuns = (runRows.results ?? []).map(mapRunRow);
  const sources = (sourceRows.results ?? []).map((row) => ({
    sourceId: String(row.source_id),
    name: String(row.name),
    sourceUrl: nullableString(row.source_url),
    recordCount: Number(row.record_count ?? 0),
    retrievedOn: String(row.retrieved_on),
  }));

  const payload: AdminOverviewResponse = {
    operator,
    summary: {
      totalPipelines: pipelines.length,
      enabledPipelines: pipelines.filter((p) => p.enabled).length,
      failingPipelines: pipelines.filter((p) => p.lastStatus === "failed").length,
      neverRunPipelines: pipelines.filter((p) => p.lastRunAt === null).length,
      totalSourceRecords: sources.reduce((sum, s) => sum + s.recordCount, 0),
    },
    pipelines,
    recentRuns,
    sources,
  };
  return jsonResponse(payload, { omitBody, cacheControl: "no-store" });
}

async function handleRunsList(request: Request, db: D1Database, omitBody: boolean): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_RUNS_LIMIT });
  if (!limit.ok) return badRequest(limit.error, omitBody);

  const pipelineId = params.get("pipelineId")?.trim() || null;
  const status = params.get("status")?.trim().toLowerCase() || null;
  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (pipelineId) {
    clauses.push("pipeline_id = ?");
    binds.push(pipelineId);
  }
  if (status) {
    clauses.push("status = ?");
    binds.push(status);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await db
    .prepare(`SELECT * FROM ingestion_runs ${whereSql} ORDER BY started_at DESC LIMIT ?`)
    .bind(...binds, limit.value ?? DEFAULT_RUNS_LIMIT)
    .all<Record<string, unknown>>();

  return jsonResponse({ runs: (rows.results ?? []).map(mapRunRow) }, { omitBody, cacheControl: "no-store" });
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Handles `/api/admin/*` routes after verifying Cloudflare Access authentication.
 */
export async function handleAdminRoute(
  request: Request,
  env: AdminRouteEnv,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<Response> {
  const auth = await verifyAdminAccess(request, env, options);
  const omitBody = request.method === "HEAD";
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, { status: auth.status, omitBody, cacheControl: "no-store" });
  }

  const { pathname } = new URL(request.url);
  const isRead = request.method === "GET" || omitBody;

  if (pathname === "/api/admin/overview") {
    if (!isRead)
      return jsonResponse(
        { error: "Method not allowed" },
        { status: 405, headers: { allow: "GET, HEAD" }, cacheControl: "no-store" },
      );
    return handleOverview(env.DB, { email: auth.email, authMode: auth.authMode }, omitBody);
  }

  if (pathname === "/api/admin/pipelines") {
    if (!isRead)
      return jsonResponse(
        { error: "Method not allowed" },
        { status: 405, headers: { allow: "GET, HEAD" }, cacheControl: "no-store" },
      );
    const rows = await env.DB.prepare("SELECT * FROM ingestion_pipelines ORDER BY pipeline_id ASC").all<
      Record<string, unknown>
    >();
    return jsonResponse(
      { pipelines: (rows.results ?? []).map(mapPipelineRow) },
      { omitBody, cacheControl: "no-store" },
    );
  }

  if (pathname === "/api/admin/runs") {
    if (!isRead)
      return jsonResponse(
        { error: "Method not allowed" },
        { status: 405, headers: { allow: "GET, HEAD" }, cacheControl: "no-store" },
      );
    return handleRunsList(request, env.DB, omitBody);
  }

  const runMatch = /^\/api\/admin\/pipelines\/([a-z0-9-]+)\/run$/.exec(pathname);
  if (runMatch) {
    if (request.method !== "POST") {
      return jsonResponse(
        { error: "Method not allowed" },
        { status: 405, headers: { allow: "POST" }, cacheControl: "no-store" },
      );
    }
    const body = await readJsonBody(request);
    if (body === null) return badRequest("Invalid JSON request body");
    const dryRun = body.dryRun === true;
    const run = await runPipelineById(env.DB, runMatch[1] as string, {
      trigger: "manual",
      triggeredBy: auth.email,
      dryRun,
      fetchImpl: options.fetchImpl,
    });
    if (!run) return notFound("Pipeline not found", { pipelineId: runMatch[1] });
    return jsonResponse({ run }, { status: 200, cacheControl: "no-store" });
  }

  const toggleMatch = /^\/api\/admin\/pipelines\/([a-z0-9-]+)$/.exec(pathname);
  if (toggleMatch) {
    if (request.method !== "PATCH") {
      return jsonResponse(
        { error: "Method not allowed" },
        { status: 405, headers: { allow: "PATCH" }, cacheControl: "no-store" },
      );
    }
    const body = await readJsonBody(request);
    if (!body || typeof body.enabled !== "boolean") {
      return badRequest("Expected JSON body with boolean `enabled` field");
    }
    const pipelineId = toggleMatch[1] as string;
    const existing = await env.DB.prepare("SELECT * FROM ingestion_pipelines WHERE pipeline_id = ?")
      .bind(pipelineId)
      .first<Record<string, unknown>>();
    if (!existing) return notFound("Pipeline not found", { pipelineId });

    await env.DB.prepare("UPDATE ingestion_pipelines SET enabled = ? WHERE pipeline_id = ?")
      .bind(body.enabled ? 1 : 0, pipelineId)
      .run();
    const updated = await env.DB.prepare("SELECT * FROM ingestion_pipelines WHERE pipeline_id = ?")
      .bind(pipelineId)
      .first<Record<string, unknown>>();
    return jsonResponse({ pipeline: updated ? mapPipelineRow(updated) : null }, { cacheControl: "no-store" });
  }

  return notFound("Not found", { path: pathname }, omitBody);
}
