import { useMemo, useState } from "react";
import { BusyLine } from "../../components/BusyLine";
import { Button } from "../../components/Button";
import { Chips } from "../../components/Chips";
import { FactStrip } from "../../components/FactStrip";
import { Icon } from "../../components/Icon";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import { SectionHead } from "../../components/SectionHead";
import { Tag } from "../../components/Tag";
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
import { type SplitSources, splitSources } from "../admin/hand-loads";
import { type BusyAction, useAdminOverview } from "../admin/useAdminOverview";
import { AppPage } from "../components/AppPage";

const RUN_FILTER_OPTIONS: ReadonlyArray<{ value: RunStatusFilter; label: string }> = [
  { value: "all", label: "All runs" },
  { value: "succeeded", label: "Succeeded" },
  { value: "failed", label: "Failed" },
  { value: "dry_run", label: "Dry runs" },
];

function StatusTag({ tone, label }: { tone: HealthTone; label: string }) {
  return <Tag kind={tone === "muted" ? "plain" : tone}>{label}</Tag>;
}

function PipelineTable({
  pipelines,
  runsById,
  busyAction,
  onTrigger,
  onToggle,
}: {
  pipelines: readonly IngestionPipelineItem[];
  runsById: ReadonlyMap<string, IngestionRunItem>;
  busyAction: BusyAction | null;
  onTrigger: (pipeline: IngestionPipelineItem, dryRun: boolean) => void;
  onToggle: (pipeline: IngestionPipelineItem) => void;
}) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Pipeline</th>
            <th scope="col">Cadence</th>
            <th scope="col">Status</th>
            <th scope="col">Last run</th>
            <th scope="col">Duration</th>
            <th scope="col">Upserted</th>
            <th scope="col">Next due</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {pipelines.map((pipeline) => {
            const health = classifyPipelineHealth(pipeline);
            const lastRun = pipeline.lastRunId ? runsById.get(pipeline.lastRunId) : undefined;
            const runBusy = busyAction?.kind === "run" && busyAction.pipelineId === pipeline.pipelineId;
            const dryBusy = busyAction?.kind === "dry" && busyAction.pipelineId === pipeline.pipelineId;
            const toggleBusy = busyAction?.kind === "toggle" && busyAction.pipelineId === pipeline.pipelineId;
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
                  <StatusTag tone={health.tone} label={health.label} />
                </td>
                <td title={pipeline.lastRunAt ?? undefined}>{formatRelativeTime(pipeline.lastRunAt)}</td>
                <td className="admin-mono">{formatDuration(lastRun?.durationMs ?? null)}</td>
                <td className="admin-mono">{lastRun ? lastRun.recordsUpserted.toLocaleString("en-US") : "—"}</td>
                <td title={pipeline.nextDueAt ?? undefined}>
                  {pipeline.enabled ? formatRelativeTime(pipeline.nextDueAt, Date.now(), "Not scheduled") : "Disabled"}
                </td>
                <td>
                  <div className="admin-actions">
                    <Button
                      kind="line"
                      isBusy={runBusy}
                      disabled={busyAction !== null && !runBusy}
                      aria-label={`${runBusy ? "Running" : "Run now"} ${pipeline.name}`}
                      onClick={() => onTrigger(pipeline, false)}
                    >
                      {runBusy ? "Running" : "Run now"}
                    </Button>
                    <Button
                      kind="line"
                      isBusy={dryBusy}
                      disabled={busyAction !== null && !dryBusy}
                      aria-label={`${dryBusy ? "Testing" : "Dry run"} ${pipeline.name}`}
                      onClick={() => onTrigger(pipeline, true)}
                    >
                      {dryBusy ? "Testing" : "Dry run"}
                    </Button>
                    <Button
                      kind="quiet"
                      isBusy={toggleBusy}
                      disabled={busyAction !== null && !toggleBusy}
                      aria-label={`${pipeline.enabled ? "Disable" : "Enable"} ${pipeline.name}`}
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

function RunHistoryTable({ runs, totalRunCount }: { runs: readonly IngestionRunItem[]; totalRunCount: number }) {
  if (totalRunCount === 0) {
    return (
      <Notice kind="info" title="No runs recorded yet">
        Use Run now or Dry run on any pipeline above to start a run.
      </Notice>
    );
  }
  if (runs.length === 0) {
    return (
      <Notice kind="info" title="No runs match this filter">
        Choose another status filter above, or use Run now or Dry run on any pipeline to start a new run.
      </Notice>
    );
  }
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Pipeline</th>
            <th scope="col">Status</th>
            <th scope="col">Trigger</th>
            <th scope="col">Started</th>
            <th scope="col">Duration</th>
            <th scope="col">Records</th>
            <th scope="col">Details</th>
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
                  <StatusTag tone={status.tone} label={status.label} />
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
                      <summary>
                        <span>View error</span>
                        <Icon name="down" />
                      </summary>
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
        Datasets appear here after an initial load or pipeline run completes.
      </Notice>
    );
  }
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Dataset</th>
            <th scope="col">Records</th>
            <th scope="col">Retrieved</th>
            <th scope="col">Freshness</th>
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
                  <StatusTag tone={freshness.tone} label={freshness.label} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function HandLoadTable({ loads }: { loads: SplitSources["byHand"] }) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Data</th>
            <th scope="col">Records</th>
            <th scope="col">Last loaded</th>
            <th scope="col">Freshness</th>
            <th scope="col">Script</th>
          </tr>
        </thead>
        <tbody>
          {loads.map(({ load, source }) => {
            const sourceUrl = source?.sourceUrl ?? load.sourceUrl;
            const freshness = source && classifySourceFreshness(source.retrievedOn);
            return (
              <tr key={load.name}>
                <td>
                  <div className="admin-cell-title">{load.name}</div>
                  <div className="admin-cell-sub">{load.use}</div>
                  {sourceUrl && (
                    <Link href={sourceUrl} className="admin-source-link">
                      Source
                    </Link>
                  )}
                </td>
                <td className="admin-mono">{source?.recordCount.toLocaleString("en-US") ?? "—"}</td>
                <td className={source ? "admin-mono" : undefined}>{source?.retrievedOn ?? "Not recorded"}</td>
                <td>
                  <StatusTag tone={freshness?.tone ?? "muted"} label={freshness?.label ?? "Unknown"} />
                </td>
                <td className="admin-mono">{load.script}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AdminDashboard({
  data,
  isRefreshing,
  busyAction,
  runFilter,
  onRunFilterChange,
  onRefresh,
  onTrigger,
  onToggle,
}: {
  data: AdminOverviewResponse;
  isRefreshing: boolean;
  busyAction: BusyAction | null;
  runFilter: RunStatusFilter;
  onRunFilterChange: (next: RunStatusFilter[]) => void;
  onRefresh: () => void;
  onTrigger: (pipeline: IngestionPipelineItem, dryRun: boolean) => void;
  onToggle: (pipeline: IngestionPipelineItem) => void;
}) {
  const runsById = useMemo(() => new Map(data.recentRuns.map((run) => [run.runId, run] as const)), [data.recentRuns]);
  const filteredRuns = useMemo(() => filterRunsByStatus(data.recentRuns, runFilter), [data.recentRuns, runFilter]);

  const { byHand, byJobs } = useMemo(() => splitSources(data.sources), [data.sources]);

  return (
    <>
      <div className="admin-operator-bar">
        <div className="admin-operator-identity">
          <span className="admin-operator-label">Signed in as</span>{" "}
          <strong className="admin-mono">{data.operator.email}</strong>{" "}
          <StatusTag
            tone={data.operator.authMode === "cloudflare-access" ? "ok" : "warn"}
            label={data.operator.authMode === "cloudflare-access" ? "Cloudflare Access" : "Local dev"}
          />
        </div>
        <div className="admin-operator-actions">
          {isRefreshing && <BusyLine>Refreshing</BusyLine>}
          <Button kind="line" onClick={onRefresh} isBusy={isRefreshing}>
            Refresh
          </Button>
        </div>
      </div>

      <FactStrip
        facts={[
          {
            label: "Enabled pipelines",
            value: `${data.summary.enabledPipelines} of ${data.summary.totalPipelines}`,
          },
          { label: "Failing pipelines", value: String(data.summary.failingPipelines) },
          { label: "Never run", value: String(data.summary.neverRunPipelines) },
          {
            label: "Source records",
            value: data.summary.totalSourceRecords.toLocaleString("en-US"),
          },
        ]}
      />

      {data.accounts && (
        <section className="admin-section" aria-label="Accounts">
          <SectionHead title="Accounts">
            <span className="note">Emails of the last 7 days</span>
          </SectionHead>
          <FactStrip
            facts={[
              { label: "People", value: data.accounts.people.toLocaleString("en-US") },
              { label: "Alerts on", value: data.accounts.alertsOn.toLocaleString("en-US") },
              { label: "Emails sent", value: data.accounts.emailsSentLastWeek.toLocaleString("en-US") },
              { label: "People who stopped them", value: data.accounts.emailsStoppedLastWeek.toLocaleString("en-US") },
            ]}
          />
        </section>
      )}

      <section className="admin-section" aria-label="Scheduled pipelines">
        <SectionHead title="Scheduled pipelines">
          <span className="note">Daily Cron trigger at 07:00 UTC</span>
        </SectionHead>
        <PipelineTable
          pipelines={data.pipelines}
          runsById={runsById}
          busyAction={busyAction}
          onTrigger={onTrigger}
          onToggle={onToggle}
        />
      </section>

      <section className="admin-section" aria-label="Loaded by hand">
        <SectionHead title="Loaded by hand">
          <span className="note">No schedule refreshes these</span>
        </SectionHead>
        <HandLoadTable loads={byHand} />
      </section>

      <section className="admin-section" aria-label="Recent runs">
        <SectionHead title="Recent runs">
          <Chips
            label="Filter runs by status"
            choices={RUN_FILTER_OPTIONS}
            values={[runFilter]}
            onChange={onRunFilterChange}
          />
        </SectionHead>
        <p className="sr" aria-live="polite">
          Showing {filteredRuns.length} of {data.recentRuns.length} recent runs.
        </p>
        <RunHistoryTable runs={filteredRuns} totalRunCount={data.recentRuns.length} />
      </section>

      <section className="admin-section" aria-label="Dataset freshness">
        <SectionHead title="Dataset freshness">
          <span className="note">Refreshed by the scheduled pipelines</span>
        </SectionHead>
        <FreshnessTable sources={byJobs} />
      </section>
    </>
  );
}

export function AdminPage() {
  const { state, isRefreshing, busyAction, toastMessage, clearToast, loadOverview, handleTrigger, handleToggle } =
    useAdminOverview();
  const [runFilter, setRunFilter] = useState<RunStatusFilter>("all");

  // Chips is multi-select; selecting a second chip switches to it, and deselecting resets to "all".
  const handleRunFilterChange = (next: RunStatusFilter[]) => {
    const picked = next.find((value) => value !== runFilter) ?? "all";
    setRunFilter(picked);
  };

  return (
    <AppPage
      currentHref="/admin"
      className="admin-page"
      toast={toastMessage && <Toast onClose={clearToast}>{toastMessage}</Toast>}
    >
      <PageHead
        title="Ingestion pipelines"
        summary="Monitor Cloudflare Cron schedules, inspect dataset freshness, and trigger dry or live runs."
      />

      {state.kind === "loading" && <LoadingRows label="Loading pipeline status" count={5} />}

      {state.kind === "unauthorized" && (
        <Notice
          kind="warn"
          title={`Cloudflare Access authentication required (HTTP ${state.status})`}
          actions={<Button onClick={() => void loadOverview("initial")}>Retry sign-in check</Button>}
        >
          {state.message} Sign in with your authorized Google account to manage pipelines.
        </Notice>
      )}

      {state.kind === "error" && (
        <Notice
          kind="error"
          title="Could not load admin overview"
          actions={<Button onClick={() => void loadOverview("initial")}>Try again</Button>}
        >
          {state.message}
        </Notice>
      )}

      {state.kind === "ready" && (
        <AdminDashboard
          data={state.data}
          isRefreshing={isRefreshing}
          busyAction={busyAction}
          runFilter={runFilter}
          onRunFilterChange={handleRunFilterChange}
          onRefresh={() => void loadOverview("refresh")}
          onTrigger={(pipeline, dryRun) => void handleTrigger(pipeline, dryRun)}
          onToggle={(pipeline) => void handleToggle(pipeline)}
        />
      )}
    </AppPage>
  );
}
