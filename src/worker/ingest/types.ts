interface PipelineExecutionContext {
  db: D1Database;
  fetchImpl: typeof fetch;
  cursor: Record<string, unknown> | null;
  dryRun: boolean;
  nowIso: string;
}

interface PipelineExecutionResult {
  recordsFetched: number;
  recordsUpserted: number;
  recordsSkipped: number;
  nextCursor: Record<string, unknown> | null;
  summary: string;
  sourceTable: string;
  sourceTitle: string;
  sourceUrl: string;
}

export type PipelineHandler = (ctx: PipelineExecutionContext) => Promise<PipelineExecutionResult>;
