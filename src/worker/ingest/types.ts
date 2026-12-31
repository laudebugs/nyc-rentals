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

const D1_STATEMENT_CHUNK_SIZE = 50;

export function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export async function runStatementChunks(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
  for (let i = 0; i < statements.length; i += D1_STATEMENT_CHUNK_SIZE) {
    await db.batch(statements.slice(i, i + D1_STATEMENT_CHUNK_SIZE));
  }
}
