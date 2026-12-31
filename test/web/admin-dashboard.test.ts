import { describe, expect, it } from "vitest";
import type { IngestionPipelineItem, IngestionRunItem } from "../../src/shared/types";
import {
  classifyPipelineHealth,
  classifyRunStatus,
  classifySourceFreshness,
  filterRunsByStatus,
  formatDuration,
  formatRelativeTime,
} from "../../src/web/admin/format";

function makePipeline(overrides: Partial<IngestionPipelineItem> = {}): IngestionPipelineItem {
  return {
    pipelineId: "citibike-stations",
    name: "Citi Bike Stations",
    description: "GBFS stations",
    cadence: "weekly",
    cadenceHours: 168,
    enabled: true,
    sourceUrl: "https://gbfs.citibikenyc.com/gbfs/en/station_information.json",
    lastRunId: "run-1",
    lastStatus: "succeeded",
    lastRunAt: "2026-12-31T07:00:00Z",
    lastSuccessAt: "2026-12-31T07:00:00Z",
    nextDueAt: "2027-01-07T07:00:00Z",
    ...overrides,
  };
}

function makeRun(overrides: Partial<IngestionRunItem> = {}): IngestionRunItem {
  return {
    runId: "run-1",
    pipelineId: "citibike-stations",
    trigger: "cron",
    dryRun: false,
    status: "succeeded",
    triggeredBy: "cloudflare-cron",
    startedAt: "2026-12-31T07:00:00Z",
    finishedAt: "2026-12-31T07:00:02Z",
    durationMs: 2100,
    recordsFetched: 250,
    recordsUpserted: 250,
    recordsSkipped: 0,
    errorMessage: null,
    meta: { summary: "Synced 250 stations" },
    ...overrides,
  };
}

describe("Admin dashboard formatting & health classification", () => {
  const nowMs = Date.parse("2026-12-31T12:00:00Z");

  it("formats durations across ms, seconds, minutes, and missing values", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(-5)).toBe("—");
    expect(formatDuration(420)).toBe("420ms");
    expect(formatDuration(2450)).toBe("2.5s");
    expect(formatDuration(59_960)).toBe("1m");
    expect(formatDuration(119_600)).toBe("2m");
    expect(formatDuration(120_000)).toBe("2m");
    expect(formatDuration(135_000)).toBe("2m 15s");
  });

  it("formats relative past and future timestamps", () => {
    expect(formatRelativeTime(null, nowMs)).toBe("Never");
    expect(formatRelativeTime(null, nowMs, "Not scheduled")).toBe("Not scheduled");
    expect(formatRelativeTime("2026-12-31T11:59:40Z", nowMs)).toBe("Just now");
    expect(formatRelativeTime("2026-12-31T11:45:00Z", nowMs)).toBe("15m ago");
    expect(formatRelativeTime("2026-12-31T07:00:00Z", nowMs)).toBe("5h ago");
    expect(formatRelativeTime("2026-12-27T12:00:00Z", nowMs)).toBe("4d ago");
    expect(formatRelativeTime("2027-01-01T07:00:00Z", nowMs)).toBe("In 19h");
    expect(formatRelativeTime("2027-01-04T12:00:00Z", nowMs)).toBe("In 4d");
  });

  it("classifies pipeline health states accurately", () => {
    expect(classifyPipelineHealth(makePipeline(), nowMs)).toEqual({ tone: "ok", label: "Healthy" });
    expect(classifyPipelineHealth(makePipeline({ enabled: false }), nowMs)).toEqual({
      tone: "muted",
      label: "Disabled",
    });
    expect(classifyPipelineHealth(makePipeline({ lastStatus: "failed" }), nowMs)).toEqual({
      tone: "error",
      label: "Failed",
    });
    expect(classifyPipelineHealth(makePipeline({ lastStatus: "running" }), nowMs)).toEqual({
      tone: "warn",
      label: "Running",
    });
    expect(classifyPipelineHealth(makePipeline({ lastRunAt: null, lastStatus: null }), nowMs)).toEqual({
      tone: "warn",
      label: "Never run",
    });
    const pastDue = { nextDueAt: "2026-12-31T08:00:00Z" };
    expect(classifyPipelineHealth(makePipeline({ ...pastDue, lastSuccessAt: "2026-12-20T07:00:00Z" }), nowMs)).toEqual({
      tone: "warn",
      label: "Overdue",
    });
    // A manual run succeeded after the Cron run failed.
    expect(classifyPipelineHealth(makePipeline(pastDue), nowMs)).toEqual({ tone: "ok", label: "Healthy" });
  });

  it("classifies run statuses and filters runs", () => {
    expect(classifyRunStatus("succeeded")).toEqual({ tone: "ok", label: "Succeeded" });
    expect(classifyRunStatus("failed")).toEqual({ tone: "error", label: "Failed" });
    expect(classifyRunStatus("running")).toEqual({ tone: "warn", label: "Running" });
    expect(classifyRunStatus("dry_run")).toEqual({ tone: "muted", label: "Dry run" });

    const runs = [
      makeRun({ runId: "1", status: "succeeded" }),
      makeRun({ runId: "2", status: "failed" }),
      makeRun({ runId: "3", status: "dry_run" }),
    ];
    expect(filterRunsByStatus(runs, "all")).toHaveLength(3);
    expect(filterRunsByStatus(runs, "failed").map((r) => r.runId)).toEqual(["2"]);
    expect(filterRunsByStatus(runs, "dry_run").map((r) => r.runId)).toEqual(["3"]);
  });

  it("classifies dataset freshness by age", () => {
    expect(classifySourceFreshness("2026-12-30", nowMs)).toEqual({ tone: "ok", label: "Fresh" });
    expect(classifySourceFreshness("2026-12-15", nowMs)).toEqual({ tone: "warn", label: "16d old" });
    expect(classifySourceFreshness("2026-10-01", nowMs)).toEqual({ tone: "muted", label: "91d old" });
    expect(classifySourceFreshness("not-a-date", nowMs)).toEqual({ tone: "muted", label: "Unknown" });
  });
});
