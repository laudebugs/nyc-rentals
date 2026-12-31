import type { IngestionPipelineItem, IngestionRunItem, IngestionRunStatus } from "../../shared/types";

export type HealthTone = "ok" | "warn" | "error" | "muted";
export type RunStatusFilter = "all" | "succeeded" | "failed" | "dry_run";

export interface StatusDisplay {
  tone: HealthTone;
  label: string;
}

const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;
const OVERDUE_GRACE_MS = MS_PER_HOUR;
const FRESH_MAX_DAYS = 7;
const AGING_MAX_DAYS = 35;

export function formatDuration(durationMs: number | null): string {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs < 0) return "—";
  if (durationMs < 1000) return `${Math.round(durationMs)}ms`;
  const roundedTenths = Math.round(durationMs / 100) / 10;
  if (roundedTenths < 60) return `${roundedTenths.toFixed(1)}s`;
  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = totalSeconds % 60;
  return remainingSeconds > 0 ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`;
}

export function formatRelativeTime(iso: string | null, nowMs = Date.now(), emptyLabel = "Never"): string {
  if (!iso) return emptyLabel;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMs = nowMs - ts;
  const isPast = diffMs >= 0;
  const absMs = Math.abs(diffMs);

  if (absMs < MS_PER_MINUTE) return isPast ? "Just now" : "In <1m";
  if (absMs < MS_PER_HOUR) {
    const mins = Math.round(absMs / MS_PER_MINUTE);
    return isPast ? `${mins}m ago` : `In ${mins}m`;
  }
  if (absMs < MS_PER_DAY * 2) {
    const hours = Math.round(absMs / MS_PER_HOUR);
    return isPast ? `${hours}h ago` : `In ${hours}h`;
  }
  const days = Math.round(absMs / MS_PER_DAY);
  return isPast ? `${days}d ago` : `In ${days}d`;
}

export function classifyPipelineHealth(pipeline: IngestionPipelineItem, nowMs = Date.now()): StatusDisplay {
  if (!pipeline.enabled) return { tone: "muted", label: "Disabled" };
  if (pipeline.lastStatus === "running") return { tone: "warn", label: "Running" };
  if (pipeline.lastStatus === "failed") return { tone: "error", label: "Failed" };
  if (!pipeline.lastRunAt) return { tone: "warn", label: "Never run" };

  if (pipeline.nextDueAt) {
    // A manual run does not move the due time, so a pipeline is on time while its last success is recent enough.
    const freshUntilMs = pipeline.lastSuccessAt
      ? Date.parse(pipeline.lastSuccessAt) + pipeline.cadenceHours * MS_PER_HOUR
      : 0;
    const dueMs = Math.max(Date.parse(pipeline.nextDueAt), freshUntilMs);
    if (Number.isFinite(dueMs) && dueMs + OVERDUE_GRACE_MS < nowMs) {
      return { tone: "warn", label: "Overdue" };
    }
  }
  if (pipeline.lastStatus === "dry_run") return { tone: "muted", label: "Dry run" };
  return { tone: "ok", label: "Healthy" };
}

export function classifyRunStatus(status: IngestionRunStatus): StatusDisplay {
  switch (status) {
    case "succeeded":
      return { tone: "ok", label: "Succeeded" };
    case "failed":
      return { tone: "error", label: "Failed" };
    case "running":
      return { tone: "warn", label: "Running" };
    case "dry_run":
      return { tone: "muted", label: "Dry run" };
  }
}

export function filterRunsByStatus(runs: readonly IngestionRunItem[], filter: RunStatusFilter): IngestionRunItem[] {
  if (filter === "all") return [...runs];
  return runs.filter((run) => run.status === filter);
}

/** Classifies a `YYYY-MM-DD` retrieval date. Datasets older than 35 days stay muted because annual loads (PLUTO, ACS) age naturally. */
export function classifySourceFreshness(retrievedOnDate: string, nowMs = Date.now()): StatusDisplay {
  const ts = Date.parse(`${retrievedOnDate}T00:00:00Z`);
  if (!Number.isFinite(ts)) return { tone: "muted", label: "Unknown" };
  const ageDays = Math.floor((nowMs - ts) / MS_PER_DAY);
  if (ageDays <= FRESH_MAX_DAYS) return { tone: "ok", label: "Fresh" };
  if (ageDays <= AGING_MAX_DAYS) return { tone: "warn", label: `${ageDays}d old` };
  return { tone: "muted", label: `${ageDays}d old` };
}
