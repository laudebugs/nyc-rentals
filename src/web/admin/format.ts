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

export function formatDuration(durationMs: number | null): string {
  if (durationMs === null || !Number.isFinite(durationMs) || durationMs < 0) return "—";
  if (durationMs < 1000) return `${Math.round(durationMs)}ms`;
  const seconds = durationMs / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const remSeconds = Math.round(seconds % 60);
  return remSeconds > 0 ? `${minutes}m ${remSeconds}s` : `${minutes}m`;
}

export function formatRelativeTime(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return "Never";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMs = nowMs - ts;
  const absMs = Math.abs(diffMs);

  if (absMs < MS_PER_MINUTE) return diffMs >= 0 ? "Just now" : "In <1m";
  if (absMs < MS_PER_HOUR) {
    const mins = Math.round(absMs / MS_PER_MINUTE);
    return diffMs >= 0 ? `${mins}m ago` : `In ${mins}m`;
  }
  if (absMs < MS_PER_DAY * 2) {
    const hours = Math.round(absMs / MS_PER_HOUR);
    return diffMs >= 0 ? `${hours}h ago` : `In ${hours}h`;
  }
  const days = Math.round(absMs / MS_PER_DAY);
  return diffMs >= 0 ? `${days}d ago` : `In ${days}d`;
}

export function classifyPipelineHealth(pipeline: IngestionPipelineItem, nowMs = Date.now()): StatusDisplay {
  if (!pipeline.enabled) return { tone: "muted", label: "Paused" };
  if (pipeline.lastStatus === "running") return { tone: "warn", label: "Running" };
  if (pipeline.lastStatus === "failed") return { tone: "error", label: "Failed" };
  if (!pipeline.lastRunAt) return { tone: "warn", label: "Never run" };

  if (pipeline.nextDueAt) {
    const dueMs = Date.parse(pipeline.nextDueAt);
    if (Number.isFinite(dueMs) && dueMs + MS_PER_HOUR < nowMs) {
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

export function classifySourceFreshness(retrievedOn: string, nowMs = Date.now()): StatusDisplay {
  const ts = Date.parse(`${retrievedOn}T00:00:00Z`);
  if (!Number.isFinite(ts)) return { tone: "muted", label: "Unknown" };
  const ageDays = Math.floor((nowMs - ts) / MS_PER_DAY);
  if (ageDays <= 7) return { tone: "ok", label: "Fresh" };
  if (ageDays <= 35) return { tone: "warn", label: `${ageDays}d old` };
  return { tone: "muted", label: `${ageDays}d old` };
}
