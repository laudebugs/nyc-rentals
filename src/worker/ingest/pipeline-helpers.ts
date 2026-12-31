import { createHash } from "node:crypto";

interface PipelineExecutionContext {
  db: D1Database;
  fetchImpl: typeof fetch;
  cursor: Record<string, unknown> | null;
  dryRun: boolean;
  nowIso: string;
}

export interface PipelineExecutionResult {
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
export const FETCH_TIMEOUT_MS = 15_000;

export const BOROUGH_BY_CODE: Record<string, string> = {
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};

export function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function makeBbl(boroughCode: unknown, block: unknown, lot: unknown): string | null {
  const boro = String(boroughCode ?? "").trim();
  const blockNum = Number(block);
  const lotNum = Number(lot);
  if (!["1", "2", "3", "4", "5"].includes(boro)) return null;
  if (!Number.isInteger(blockNum) || blockNum <= 0 || !Number.isInteger(lotNum) || lotNum <= 0) return null;
  return `${boro}${String(blockNum).padStart(5, "0")}${String(lotNum).padStart(4, "0")}`;
}

export function buildSocrataUrl(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

/** Quotes a value for a Socrata query. */
export function soqlText(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** The date as YYYY-MM-DD, which is how Canadian English writes it. The importers use New York's date too. */
export function dateInNewYork(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** Must equal `stableId` in `scripts/ingest/sql-helpers.mjs`, so that a pipeline updates the rows that an importer loaded. */
export function stableId(prefix: string, key: string): string {
  return `${prefix}_${createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
}

export async function runStatementChunks(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
  for (let i = 0; i < statements.length; i += D1_STATEMENT_CHUNK_SIZE) {
    const chunk = statements.slice(i, i + D1_STATEMENT_CHUNK_SIZE);
    await db.batch(chunk);
  }
}

export async function fetchJson<T>(fetchImpl: typeof fetch, url: string): Promise<T> {
  const response = await fetchImpl(url, {
    headers: { accept: "application/json", "user-agent": "nyc-rentals-ingest/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  return (await response.json()) as T;
}
