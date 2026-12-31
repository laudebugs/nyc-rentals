import type { IngestionCadence, IngestionPipelineItem, IngestionRunItem, IngestionRunStatus } from "../../shared/types";
import { nullableNumber, nullableString } from "../api/query-helpers";
import { PIPELINE_HANDLERS } from "./pipelines";

export interface RunPipelineOptions {
  trigger: "cron" | "manual";
  triggeredBy: string;
  dryRun?: boolean;
  fetchImpl?: typeof fetch;
  now?: Date;
}

function parseJsonObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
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
    lastRunId: nullableString(row.last_run_id),
    lastStatus: nullableString(row.last_status) as IngestionRunStatus | null,
    lastRunAt: nullableString(row.last_run_at),
    lastSuccessAt: nullableString(row.last_success_at),
    nextDueAt: nullableString(row.next_due_at),
  };
}

export function mapRunRow(row: Record<string, unknown>): IngestionRunItem {
  return {
    runId: String(row.run_id),
    pipelineId: String(row.pipeline_id),
    trigger: String(row.trigger) as "cron" | "manual",
    dryRun: Number(row.dry_run) === 1,
    status: String(row.status) as IngestionRunStatus,
    triggeredBy: nullableString(row.triggered_by),
    startedAt: String(row.started_at),
    finishedAt: nullableString(row.finished_at),
    durationMs: nullableNumber(row.duration_ms),
    recordsFetched: Number(row.records_fetched ?? 0),
    recordsUpserted: Number(row.records_upserted ?? 0),
    recordsSkipped: Number(row.records_skipped ?? 0),
    errorMessage: nullableString(row.error_message),
    meta: parseJsonObject(nullableString(row.meta_json)),
  };
}

function addHoursIso(base: Date, hours: number): string {
  return new Date(base.getTime() + hours * 3_600_000).toISOString();
}

function generateRunId(pipelineId: string, startedAt: Date): string {
  const rand = crypto.randomUUID().slice(0, 8);
  return `run_${pipelineId}_${startedAt.getTime()}_${rand}`;
}

/**
 * Executes a single registered pipeline by ID, recording start/end status, counts,
 * cursor progression, and errors in D1 (`ingestion_runs` and `ingestion_pipelines`).
 */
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

  const startedAt = options.now ?? new Date();
  const startedIso = startedAt.toISOString();
  const dryRun = options.dryRun === true;
  const runId = generateRunId(pipelineId, startedAt);
  const cursor = parseJsonObject(nullableString(pipelineRow.cursor_json));
  const cadenceHours = Number(pipelineRow.cadence_hours ?? 24);

  await db
    .prepare(
      `INSERT INTO ingestion_runs (run_id, pipeline_id, trigger, dry_run, status, triggered_by, started_at)
       VALUES (?, ?, ?, ?, 'running', ?, ?)`,
    )
    .bind(runId, pipelineId, options.trigger, dryRun ? 1 : 0, options.triggeredBy, startedIso)
    .run();

  await db
    .prepare(
      "UPDATE ingestion_pipelines SET last_run_id = ?, last_status = 'running', last_run_at = ? WHERE pipeline_id = ?",
    )
    .bind(runId, startedIso, pipelineId)
    .run();

  const startMs = Date.now();
  try {
    const result = await handler({
      db,
      fetchImpl: options.fetchImpl ?? fetch,
      dryRun,
      cursor,
      nowIso: startedIso,
    });
    const finishedAt = new Date();
    const finishedIso = finishedAt.toISOString();
    const durationMs = Math.max(0, Date.now() - startMs);
    const status: IngestionRunStatus = dryRun ? "dry_run" : "succeeded";
    const metaJson = result.meta ? JSON.stringify(result.meta) : null;

    await db
      .prepare(
        `UPDATE ingestion_runs
         SET status = ?, finished_at = ?, duration_ms = ?, records_fetched = ?, records_upserted = ?, records_skipped = ?, meta_json = ?
         WHERE run_id = ?`,
      )
      .bind(
        status,
        finishedIso,
        durationMs,
        result.recordsFetched,
        result.recordsUpserted,
        result.recordsSkipped,
        metaJson,
        runId,
      )
      .run();

    const nextDueAt = dryRun ? nullableString(pipelineRow.next_due_at) : addHoursIso(startedAt, cadenceHours);
    const nextCursorJson = dryRun
      ? nullableString(pipelineRow.cursor_json)
      : result.nextCursor
        ? JSON.stringify(result.nextCursor)
        : null;
    const lastSuccessAt = dryRun ? nullableString(pipelineRow.last_success_at) : finishedIso;

    await db
      .prepare(
        `UPDATE ingestion_pipelines
         SET last_status = ?, last_success_at = ?, next_due_at = ?, cursor_json = ?
         WHERE pipeline_id = ?`,
      )
      .bind(status, lastSuccessAt, nextDueAt, nextCursorJson, pipelineId)
      .run();

    const saved = await db
      .prepare("SELECT * FROM ingestion_runs WHERE run_id = ?")
      .bind(runId)
      .first<Record<string, unknown>>();
    return saved ? mapRunRow(saved) : null;
  } catch (err) {
    const finishedIso = new Date().toISOString();
    const durationMs = Math.max(0, Date.now() - startMs);
    const errorMessage = err instanceof Error ? err.message : String(err);

    await db
      .prepare(
        `UPDATE ingestion_runs
         SET status = 'failed', finished_at = ?, duration_ms = ?, error_message = ?
         WHERE run_id = ?`,
      )
      .bind(finishedIso, durationMs, errorMessage, runId)
      .run();

    await db
      .prepare("UPDATE ingestion_pipelines SET last_status = 'failed' WHERE pipeline_id = ?")
      .bind(pipelineId)
      .run();

    const saved = await db
      .prepare("SELECT * FROM ingestion_runs WHERE run_id = ?")
      .bind(runId)
      .first<Record<string, unknown>>();
    return saved ? mapRunRow(saved) : null;
  }
}

/**
 * Runs every enabled pipeline whose `next_due_at` is null or <= `now`.
 * Failures are isolated per pipeline so one broken upstream never blocks others.
 */
export async function runDuePipelines(
  db: D1Database,
  options: { fetchImpl?: typeof fetch; now?: Date } = {},
): Promise<IngestionRunItem[]> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const dueRows = await db
    .prepare(
      `SELECT pipeline_id FROM ingestion_pipelines
       WHERE enabled = 1 AND cadence != 'manual' AND (next_due_at IS NULL OR next_due_at <= ?)
       ORDER BY pipeline_id ASC`,
    )
    .bind(nowIso)
    .all<{ pipeline_id: string }>();

  const runs: IngestionRunItem[] = [];
  for (const row of dueRows.results ?? []) {
    const run = await runPipelineById(db, row.pipeline_id, {
      trigger: "cron",
      triggeredBy: "cron",
      dryRun: false,
      fetchImpl: options.fetchImpl,
      now,
    });
    if (run) runs.push(run);
  }
  return runs;
}
