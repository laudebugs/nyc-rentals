import { useCallback, useEffect, useRef, useState } from "react";
import type { AdminOverviewResponse, IngestionPipelineItem, IngestionRunItem } from "../../shared/types";

export type OverviewLoadState =
  | { kind: "loading" }
  | { kind: "unauthorized"; status: 401 | 403; message: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: AdminOverviewResponse };

export interface BusyAction {
  kind: "run" | "dry" | "toggle";
  pipelineId: string;
}

export function useAdminOverview() {
  const [state, setState] = useState<OverviewLoadState>({ kind: "loading" });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<BusyAction | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const activeController = useRef<AbortController | null>(null);

  const loadOverview = useCallback(async (mode: "initial" | "refresh" = "initial") => {
    activeController.current?.abort();
    const controller = new AbortController();
    activeController.current = controller;

    if (mode === "refresh") {
      setIsRefreshing(true);
    } else {
      setState({ kind: "loading" });
    }

    try {
      const response = await fetch("/api/admin/overview", { cache: "no-store", signal: controller.signal });
      if (response.status === 401 || response.status === 403) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setState({
          kind: "unauthorized",
          status: response.status,
          message: body?.error ?? "No active Cloudflare Access session was found.",
        });
        return;
      }
      if (!response.ok) {
        const message = `Admin API responded with HTTP ${response.status}.`;
        if (mode === "refresh") {
          setToastMessage(`Refresh failed: ${message}`);
        } else {
          setState({ kind: "error", message });
        }
        return;
      }
      const data = (await response.json()) as AdminOverviewResponse;
      if (!controller.signal.aborted) {
        setState({ kind: "ready", data });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : "Could not reach /api/admin/overview.";
      if (mode === "refresh") {
        setToastMessage(`Refresh failed: ${message}`);
      } else {
        setState({ kind: "error", message });
      }
    } finally {
      if (activeController.current === controller) {
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadOverview("initial");
    return () => {
      activeController.current?.abort();
    };
  }, [loadOverview]);

  const handleTrigger = useCallback(
    async (pipeline: IngestionPipelineItem, dryRun: boolean) => {
      setBusyAction({ kind: dryRun ? "dry" : "run", pipelineId: pipeline.pipelineId });
      try {
        const response = await fetch(`/api/admin/pipelines/${encodeURIComponent(pipeline.pipelineId)}/run`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ dryRun }),
        });
        const body = (await response.json().catch(() => null)) as { run?: IngestionRunItem; error?: string } | null;
        if (!response.ok || body?.run?.status === "failed") {
          const reason = body?.run?.errorMessage ?? body?.error ?? `HTTP ${response.status}`;
          setToastMessage(`${pipeline.name} failed: ${reason}`);
        } else {
          const count = body?.run?.recordsUpserted ?? 0;
          setToastMessage(
            dryRun
              ? `${pipeline.name} dry run parsed ${count.toLocaleString("en-US")} records (no writes).`
              : `${pipeline.name} synced ${count.toLocaleString("en-US")} records.`,
          );
        }
        await loadOverview("refresh");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Network request failed";
        setToastMessage(`${pipeline.name} failed: ${message}`);
      } finally {
        setBusyAction(null);
      }
    },
    [loadOverview],
  );

  const handleToggle = useCallback(
    async (pipeline: IngestionPipelineItem) => {
      setBusyAction({ kind: "toggle", pipelineId: pipeline.pipelineId });
      try {
        const nextEnabled = !pipeline.enabled;
        const response = await fetch(`/api/admin/pipelines/${encodeURIComponent(pipeline.pipelineId)}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ enabled: nextEnabled }),
        });
        if (!response.ok) {
          setToastMessage(`Could not update ${pipeline.name} (HTTP ${response.status}).`);
        } else {
          setToastMessage(`${pipeline.name} ${nextEnabled ? "enabled" : "disabled"} for scheduled Cron runs.`);
        }
        await loadOverview("refresh");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Network request failed";
        setToastMessage(`Could not update ${pipeline.name}: ${message}`);
      } finally {
        setBusyAction(null);
      }
    },
    [loadOverview],
  );

  return {
    state,
    isRefreshing,
    busyAction,
    toastMessage,
    clearToast: () => setToastMessage(null),
    loadOverview,
    handleTrigger,
    handleToggle,
  };
}
