import { useCallback, useEffect, useMemo, useState } from "react";
import { BusyLine } from "../../components/BusyLine";
import { Button } from "../../components/Button";
import { Chips } from "../../components/Chips";
import { FactStrip } from "../../components/FactStrip";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import { SectionHead } from "../../components/SectionHead";
import { Toast } from "../../components/Toast";
import type { AdminOverviewResponse, IngestionPipelineItem, IngestionRunItem, MetaResponse } from "../../shared/types";
import {
  classifyPipelineHealth,
  classifyRunStatus,
  classifySourceFreshness,
  filterRunsByStatus,
  formatDuration,
  formatRelativeTime,
  type HealthTone,
  type RunStatusFilter,
} from "../admin/format";
import { AppPage } from "../components/AppPage";

type OverviewLoadState =
  | { kind: "loading" }
  | { kind: "unauthorized"; status: 401 | 403; message: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: AdminOverviewResponse };

const RUN_FILTER_OPTIONS: ReadonlyArray<{ value: RunStatusFilter; label: string }> = [
  { value: "all", label: "All runs" },
  { value: "succeeded", label: "Succeeded" },
  { value: "failed", label: "Failed" },
  { value: "dry_run", label: "Dry runs" },
];

function StatusPill({ tone, label }: { tone: HealthTone; label: string }) {
  return <span className={`admin-pill admin-pill--${tone}`}>{label}</span>;
}

function PipelineTable({
  pipelines,
  busyAction,
  onTrigger,
  onToggle,
}: {
  pipelines: readonly IngestionPipelineItem[];
  busyAction: string | null;
  onTrigger: (pipeline: IngestionPipelineItem, dryRun: boolean) => void;
  onToggle: (pipeline: IngestionPipelineItem) => void;
}) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Pipeline</th>
            <th>Cadence</th>
            <th>Status</th>
            <th>Last run</th>
            <th>Next due</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {pipelines.map((pipeline) => {
            const health = classifyPipelineHealth(pipeline);
            const runBusy = busyAction === `run:${pipeline.pipelineId}`;
            const dryBusy = busyAction === `dry:${pipeline.pipelineId}`;
            const toggleBusy = busyAction === `toggle:${pipeline.pipelineId}`;
            return (
              <tr key={pipeline.pipelineId}>
                <td>
                  <div className="admin-cell-title">{pipeline.name}</div>
                  <div className="admin-cell-sub">{pipeline.description}</div>
                  <Link href={pipeline.sourceUrl} className="admin-source-link">
                    Source endpoint
                  </Link>
                </td>
                <td className="admin-mono">{pipeline.cadence}</td>
                <td>
                  <StatusPill tone={health.tone} label={health.label} />
                </td>
                <td title={pipeline.lastRunAt ?? undefined}>{formatRelativeTime(pipeline.lastRunAt)}</td>
                <td title={pipeline.nextDueAt ?? undefined}>
                  {pipeline.enabled ? formatRelativeTime(pipeline.nextDueAt) : "Paused"}
                </td>
                <td>
                  <div className="admin-actions">
                    <Button
                      kind="main"
                      isBusy={runBusy}
                      disabled={busyAction !== null && !runBusy}
                      onClick={() => onTrigger(pipeline, false)}
                    >
                      {runBusy ? "Running" : "Run now"}
                    </Button>
                    <Button
                      kind="line"
                      isBusy={dryBusy}
                      disabled={busyAction !== null && !dryBusy}
                      onClick={() => onTrigger(pipeline, true)}
                    >
                      {dryBusy ? "Testing" : "Dry run"}
                    </Button>
                    <Button
                      kind="quiet"
                      isBusy={toggleBusy}
                      disabled={busyAction !== null && !toggleBusy}
                      onClick={() => onToggle(pipeline)}
                    >
                      {pipeline.enabled ? "Disable" : "Enable"}
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RunHistoryTable({ runs }: { runs: readonly IngestionRunItem[] }) {
  if (runs.length === 0) {
    return (
      <Notice kind="info" title="No runs match this filter">
        Use Run now or Dry run on any pipeline above to record the first execution.
      </Notice>
    );
  }
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Pipeline</th>
            <th>Status</th>
            <th>Trigger</th>
            <th>Started</th>
            <th>Duration</th>
            <th>Records</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => {
            const status = classifyRunStatus(run.status);
            const summary = typeof run.meta?.summary === "string" ? run.meta.summary : null;
            return (
              <tr key={run.runId}>
                <td className="admin-mono">{run.pipelineId}</td>
                <td>
                  <StatusPill tone={status.tone} label={status.label} />
                </td>
                <td>
                  <span>{run.trigger}</span>
                  {run.triggeredBy && <div className="admin-cell-sub">{run.triggeredBy}</div>}
                </td>
                <td title={run.startedAt}>{formatRelativeTime(run.startedAt)}</td>
                <td className="admin-mono">{formatDuration(run.durationMs)}</td>
                <td className="admin-mono">
                  {run.recordsUpserted.toLocaleString("en-US")} / {run.recordsFetched.toLocaleString("en-US")}
                  {run.recordsSkipped > 0 && <div className="admin-cell-sub">{run.recordsSkipped} skipped</div>}
                </td>
                <td>
                  {run.errorMessage ? (
                    <details className="admin-error-details">
                      <summary>View error</summary>
                      <pre>{run.errorMessage}</pre>
                    </details>
                  ) : (
                    <span className="admin-cell-sub">{summary ?? "—"}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FreshnessTable({ sources }: { sources: readonly MetaResponse["sources"][number][] }) {
  if (sources.length === 0) {
    return (
      <Notice kind="info" title="No datasets recorded yet">
        Data sources appear here after an initial load or scheduled pipeline run completes.
      </Notice>
    );
  }
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th>Dataset</th>
            <th>Records</th>
            <th>Retrieved</th>
            <th>Freshness</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((source) => {
            const freshness = classifySourceFreshness(source.retrievedOn);
            return (
              <tr key={source.sourceId}>
                <td>
                  <div className="admin-cell-title">{source.name}</div>
                  <div className="admin-cell-sub admin-mono">{source.sourceId}</div>
                  {source.sourceUrl && (
                    <Link href={source.sourceUrl} className="admin-source-link">
                      Source
                    </Link>
                  )}
                </td>
                <td className="admin-mono">{source.recordCount.toLocaleString("en-US")}</td>
                <td className="admin-mono">{source.retrievedOn}</td>
                <td>
                  <StatusPill tone={freshness.tone} label={freshness.label} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AdminPage() {
  const [state, setState] = useState<OverviewLoadState>({ kind: "loading" });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [runFilter, setRunFilter] = useState<RunStatusFilter>("all");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadOverview = useCallback(async (background = false) => {
    if (background) setIsRefreshing(true);
    else setState({ kind: "loading" });
    try {
      const response = await fetch("/api/admin/overview", { cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setState({
          kind: "unauthorized",
          status: response.status,
          message: body?.error ?? "Sign in through Cloudflare Access to view ingestion pipelines.",
        });
        return;
      }
      if (!response.ok) {
        setState({ kind: "error", message: `Admin API responded with HTTP ${response.status}.` });
        return;
      }
      const data = (await response.json()) as AdminOverviewResponse;
      setState({ kind: "ready", data });
    } catch (error) {
      setState({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not reach /api/admin/overview.",
      });
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const handleTrigger = useCallback(
    async (pipeline: IngestionPipelineItem, dryRun: boolean) => {
      setBusyAction(`${dryRun ? "dry" : "run"}:${pipeline.pipelineId}`);
      try {
        const res = await fetch(`/api/admin/pipelines/${encodeURIComponent(pipeline.pipelineId)}/run`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ dryRun }),
        });
        const body = (await res.json().catch(() => null)) as { run?: IngestionRunItem; error?: string } | null;
        if (!res.ok || body?.run?.status === "failed") {
          const reason = body?.run?.errorMessage ?? body?.error ?? `HTTP ${res.status}`;
          setToastMessage(`${pipeline.name} failed: ${reason}`);
        } else {
          const count = body?.run?.recordsUpserted ?? 0;
          setToastMessage(
            dryRun
              ? `${pipeline.name} dry run parsed ${count.toLocaleString("en-US")} records (no writes).`
              : `${pipeline.name} synced ${count.toLocaleString("en-US")} records.`,
          );
        }
        await loadOverview(true);
      } finally {
        setBusyAction(null);
      }
    },
    [loadOverview],
  );

  const handleToggle = useCallback(
    async (pipeline: IngestionPipelineItem) => {
      setBusyAction(`toggle:${pipeline.pipelineId}`);
      try {
        const nextEnabled = !pipeline.enabled;
        const res = await fetch(`/api/admin/pipelines/${encodeURIComponent(pipeline.pipelineId)}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ enabled: nextEnabled }),
        });
        if (!res.ok) {
          setToastMessage(`Could not update ${pipeline.name} (HTTP ${res.status}).`);
        } else {
          setToastMessage(`${pipeline.name} ${nextEnabled ? "enabled" : "paused"} for scheduled Cron runs.`);
        }
        await loadOverview(true);
      } finally {
        setBusyAction(null);
      }
    },
    [loadOverview],
  );

  const filteredRuns = useMemo(
    () => (state.kind === "ready" ? filterRunsByStatus(state.data.recentRuns, runFilter) : []),
    [state, runFilter],
  );

  return (
    <AppPage currentHref="/admin" className="admin-page">
      <PageHead
        title="Ingestion pipelines"
        summary="Monitor Cloudflare Cron schedules, inspect dataset freshness, and trigger dry-run or live refreshes."
      />

      {state.kind === "loading" && <LoadingRows label="Loading pipeline status" count={5} />}

      {state.kind === "unauthorized" && (
        <Notice
          kind="warn"
          title={`Cloudflare Access authentication required (HTTP ${state.status})`}
          actions={<Button onClick={() => void loadOverview(false)}>Retry sign-in check</Button>}
        >
          {state.message} Sign in with your authorized Google account through Cloudflare Access to manage pipelines.
        </Notice>
      )}

      {state.kind === "error" && (
        <Notice
          kind="error"
          title="Could not load admin overview"
          actions={<Button onClick={() => void loadOverview(false)}>Try again</Button>}
        >
          {state.message}
        </Notice>
      )}

      {state.kind === "ready" && (
        <>
          <div className="admin-operator-bar">
            <div>
              <span className="admin-operator-label">Signed in as</span>{" "}
              <strong className="admin-mono">{state.data.operator.email}</strong>{" "}
              <StatusPill
                tone={state.data.operator.authMode === "cloudflare-access" ? "ok" : "warn"}
                label={state.data.operator.authMode === "cloudflare-access" ? "Cloudflare Access" : "Local dev"}
              />
            </div>
            <div className="admin-operator-actions">
              {isRefreshing && <BusyLine>Refreshing</BusyLine>}
              <Button kind="line" onClick={() => void loadOverview(true)} isBusy={isRefreshing}>
                Refresh
              </Button>
            </div>
          </div>

          <FactStrip
            facts={[
              {
                label: "Enabled pipelines",
                value: `${state.data.summary.enabledPipelines} of ${state.data.summary.totalPipelines}`,
              },
              { label: "Failing pipelines", value: String(state.data.summary.failingPipelines) },
              { label: "Never run", value: String(state.data.summary.neverRunPipelines) },
              {
                label: "Tracked source rows",
                value: state.data.summary.totalSourceRecords.toLocaleString("en-US"),
              },
            ]}
          />

          <section className="admin-section" aria-label="Scheduled pipelines">
            <SectionHead title="Scheduled pipelines">
              <span className="note">Daily Cron trigger at 07:00 UTC</span>
            </SectionHead>
            <PipelineTable
              pipelines={state.data.pipelines}
              busyAction={busyAction}
              onTrigger={(pipeline, dryRun) => void handleTrigger(pipeline, dryRun)}
              onToggle={(pipeline) => void handleToggle(pipeline)}
            />
          </section>

          <section className="admin-section" aria-label="Recent runs">
            <SectionHead title="Recent runs">
              <Chips
                label="Filter runs by status"
                choices={RUN_FILTER_OPTIONS}
                values={[runFilter]}
                onChange={(next) => {
                  const picked = next.find((value) => value !== runFilter) ?? "all";
                  setRunFilter(picked);
                }}
              />
            </SectionHead>
            <RunHistoryTable runs={filteredRuns} />
          </section>

          <section className="admin-section" aria-label="Dataset freshness">
            <SectionHead title="Dataset freshness">
              <span className="note">Backed by D1 data_sources</span>
            </SectionHead>
            <FreshnessTable sources={state.data.sources} />
          </section>
        </>
      )}

      {toastMessage && <Toast onClose={() => setToastMessage(null)}>{toastMessage}</Toast>}
    </AppPage>
  );
}
