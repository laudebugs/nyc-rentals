import type { IngestionCadence, IngestionPipelineItem, IngestionRunItem, IngestionRunStatus } from "../../shared/types";
import { bindSafeFetch } from "./pipeline-helpers";
import { PIPELINE_HANDLERS } from "./pipelines";

const HOUR_MS = 60 * 60 * 1000;
/**
 * The cron starts at about the same time each day. A daily run that is due exactly 24 hours later can miss the next
 * start by seconds, and then runs every other day.
 */
const DUE_EARLY_MS = HOUR_MS;

export function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function mapPipelineRow(row: Record<string, unknown>): IngestionPipelineItem {
  return {
    pipelineId: String(row.pipeline_id),
    name: String(row.name),
    description: String(row.description),
    cadence: String(row.cadence) as IngestionCadence,
    cadenceHours: Number(row.cadence_hours ?? 24),
    enabled: Number(row.enabled) === 1,
    sourceUrl: String(row.source_url),
    lastRunId: row.last_run_id ? String(row.last_run_id) : null,
    lastStatus: row.last_status ? (String(row.last_status) as IngestionRunStatus) : null,
    lastRunAt: row.last_run_at ? String(row.last_run_at) : null,
    lastSuccessAt: row.last_success_at ? String(row.last_success_at) : null,
    nextDueAt: row.next_due_at ? String(row.next_due_at) : null,
  };
}

export function mapRunRow(row: Record<string, unknown>): IngestionRunItem {
  return {
    runId: String(row.run_id),
    pipelineId: String(row.pipeline_id),
    trigger: String(row.trigger) as "cron" | "manual",
    dryRun: Number(row.dry_run) === 1,
    status: String(row.status) as IngestionRunStatus,
    triggeredBy: row.triggered_by ? String(row.triggered_by) : null,
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
    durationMs: row.duration_ms !== null && row.duration_ms !== undefined ? Number(row.duration_ms) : null,
    recordsFetched: Number(row.records_fetched ?? 0),
    recordsUpserted: Number(row.records_upserted ?? 0),
    recordsSkipped: Number(row.records_skipped ?? 0),
    errorMessage: row.error_message ? String(row.error_message) : null,
    meta: parseJsonObject(row.meta_json ? String(row.meta_json) : null),
  };
}

export interface RunPipelineOptions {
  trigger: "cron" | "manual";
  triggeredBy?: string | null;
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

function resolveNextCursorJson(
  dryRun: boolean,
  nextCursor: Record<string, unknown> | null,
  previousCursor: Record<string, unknown> | null,
): string | null {
  if (dryRun) {
    return previousCursor ? JSON.stringify(previousCursor) : null;
  }
  if (nextCursor) {
    return JSON.stringify(nextCursor);
  }
  return previousCursor ? JSON.stringify(previousCursor) : null;
}

async function markRunStarted(
  db: D1Database,
  runId: string,
  pipelineId: string,
  trigger: "cron" | "manual",
  triggeredBy: string | null,
  dryRun: boolean,
  startedIso: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ingestion_runs (
         run_id, pipeline_id, trigger, dry_run, status, triggered_by, started_at
       ) VALUES (?, ?, ?, ?, 'running', ?, ?)`,
    )
    .bind(runId, pipelineId, trigger, dryRun ? 1 : 0, triggeredBy, startedIso)
    .run();

  if (!dryRun) {
    await db
      .prepare(
        `UPDATE ingestion_pipelines
         SET last_run_id = ?, last_status = 'running', last_run_at = ?
         WHERE pipeline_id = ?`,
      )
      .bind(runId, startedIso, pipelineId)
      .run();
  }
}

async function markRunFinished(
  db: D1Database,
  args: {
    runId: string;
    pipeline: IngestionPipelineItem;
    previousCursor: Record<string, unknown> | null;
    dryRun: boolean;
    trigger: "cron" | "manual";
    startedMs: number;
    finishedIso: string;
    durationMs: number;
    result: {
      recordsFetched: number;
      recordsUpserted: number;
      recordsSkipped: number;
      nextCursor: Record<string, unknown> | null;
      summary: string;
      sourceTable: string;
      sourceTitle: string;
      sourceUrl: string;
    };
  },
): Promise<void> {
  const { runId, pipeline, previousCursor, dryRun, trigger, startedMs, finishedIso, durationMs, result } = args;
  const finalStatus: IngestionRunStatus = dryRun ? "dry_run" : "succeeded";
  const metaJson = JSON.stringify({ summary: result.summary, nextCursor: result.nextCursor });

  await db
    .prepare(
      `UPDATE ingestion_runs
       SET status = ?, finished_at = ?, duration_ms = ?,
           records_fetched = ?, records_upserted = ?, records_skipped = ?,
           error_message = NULL, meta_json = ?
       WHERE run_id = ?`,
    )
    .bind(
      finalStatus,
      finishedIso,
      durationMs,
      result.recordsFetched,
      result.recordsUpserted,
      result.recordsSkipped,
      metaJson,
      runId,
    )
    .run();

  if (dryRun) return;

  // A manual run leaves the schedule alone, or one at noon would make the next morning's cron skip the pipeline.
  const nextDueAt =
    trigger === "manual"
      ? pipeline.nextDueAt
      : new Date(startedMs + pipeline.cadenceHours * HOUR_MS - DUE_EARLY_MS).toISOString();
  const nextCursorJson = resolveNextCursorJson(false, result.nextCursor, previousCursor);

  await db
    .prepare(
      `UPDATE ingestion_pipelines
       SET last_run_id = ?, last_status = 'succeeded', last_run_at = ?, last_success_at = ?,
           next_due_at = ?, cursor_json = ?
       WHERE pipeline_id = ?`,
    )
    .bind(runId, finishedIso, finishedIso, nextDueAt, nextCursorJson, pipeline.pipelineId)
    .run();

  await db
    .prepare(
      `INSERT INTO data_sources (source_id, name, source_url, record_count, retrieved_on)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(source_id) DO UPDATE SET
         name = excluded.name,
         source_url = excluded.source_url,
         record_count = excluded.record_count,
         retrieved_on = excluded.retrieved_on`,
    )
    .bind(
      `pipeline:${pipeline.pipelineId}`,
      result.sourceTitle,
      result.sourceUrl,
      result.recordsUpserted,
      finishedIso.slice(0, 10),
    )
    .run();
}

async function markRunFailed(
  db: D1Database,
  runId: string,
  pipelineId: string,
  dryRun: boolean,
  finishedIso: string,
  durationMs: number,
  message: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE ingestion_runs
       SET status = 'failed', finished_at = ?, duration_ms = ?, error_message = ?
       WHERE run_id = ?`,
    )
    .bind(finishedIso, durationMs, message, runId)
    .run();

  if (!dryRun) {
    await db
      .prepare(
        `UPDATE ingestion_pipelines
         SET last_run_id = ?, last_status = 'failed', last_run_at = ?
         WHERE pipeline_id = ?`,
      )
      .bind(runId, finishedIso, pipelineId)
      .run();
  }
}

async function loadRunById(db: D1Database, runId: string): Promise<IngestionRunItem> {
  const row = await db
    .prepare("SELECT * FROM ingestion_runs WHERE run_id = ?")
    .bind(runId)
    .first<Record<string, unknown>>();
  if (!row) throw new Error(`Run not found after execution: ${runId}`);
  return mapRunRow(row);
}

export async function runPipelineById(
  db: D1Database,
  pipelineId: string,
  options: RunPipelineOptions,
): Promise<IngestionRunItem | null> {
  const pipelineRow = await db
    .prepare("SELECT * FROM ingestion_pipelines WHERE pipeline_id = ?")
    .bind(pipelineId)
    .first<Record<string, unknown>>();
  if (!pipelineRow) return null;

  const handler = PIPELINE_HANDLERS[pipelineId];
  if (!handler) {
    throw new Error(`No handler registered for pipeline: ${pipelineId}`);
  }

  const pipeline = mapPipelineRow(pipelineRow);
  const previousCursor = parseJsonObject(pipelineRow.cursor_json ? String(pipelineRow.cursor_json) : null);
  const startedMs = options.nowMs ?? Date.now();
  const startedIso = new Date(startedMs).toISOString();
  const runId = crypto.randomUUID();
  const dryRun = Boolean(options.dryRun);

  await markRunStarted(db, runId, pipelineId, options.trigger, options.triggeredBy ?? null, dryRun, startedIso);

  try {
    const result = await handler({
      db,
      fetchImpl: bindSafeFetch(options.fetchImpl),
      cursor: previousCursor,
      dryRun,
      nowIso: startedIso,
    });
    const finishedMs = Date.now();
    await markRunFinished(db, {
      runId,
      pipeline,
      previousCursor,
      dryRun,
      trigger: options.trigger,
      startedMs,
      finishedIso: new Date(finishedMs).toISOString(),
      durationMs: Math.max(0, finishedMs - startedMs),
      result,
    });
  } catch (err) {
    const finishedMs = Date.now();
    const message = err instanceof Error ? err.message : String(err);
    await markRunFailed(
      db,
      runId,
      pipelineId,
      dryRun,
      new Date(finishedMs).toISOString(),
      Math.max(0, finishedMs - startedMs),
      message,
    );
  }

  return loadRunById(db, runId);
}

/**
 * Runs every enabled pipeline whose `next_due_at` is null or <= `nowIso`.
 * Failures are isolated per pipeline so one broken upstream or misconfigured row never blocks others.
 */
export async function runDuePipelines(
  db: D1Database,
  options: { fetchImpl?: typeof fetch; nowMs?: number } = {},
): Promise<IngestionRunItem[]> {
  const nowMs = options.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const due = await db
    .prepare(
      `SELECT pipeline_id
       FROM ingestion_pipelines
       WHERE enabled = 1 AND (next_due_at IS NULL OR next_due_at <= ?)
       ORDER BY pipeline_id ASC`,
    )
    .bind(nowIso)
    .all<{ pipeline_id: string }>();

  const runs: IngestionRunItem[] = [];
  for (const row of due.results ?? []) {
    try {
      const run = await runPipelineById(db, row.pipeline_id, {
        trigger: "cron",
        triggeredBy: "cloudflare-cron",
        dryRun: false,
        fetchImpl: options.fetchImpl,
        nowMs,
      });
      if (run) runs.push(run);
    } catch {
      // Isolate misconfigured rows or transient D1 errors so remaining due pipelines still execute.
    }
  }
  return runs;
}
