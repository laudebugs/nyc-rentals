/**
 * Standalone fetch signature with `this: void` so TypeScript rejects method calls like `ctx.fetchImpl(...)`,
 * which throw `TypeError: Illegal invocation` against Cloudflare Workers' native `fetch`.
 */
export type StandaloneFetch = (this: void, input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

interface PipelineExecutionContext {
  db: D1Database;
  fetchImpl: StandaloneFetch;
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
const FETCH_TIMEOUT_MS = 15_000;
const ERROR_SNIPPET_LIMIT = 160;

export const BOROUGH_BY_CODE: Record<string, string> = {
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};

/** Wraps native or injected `fetch` in an arrow function so `this` is never bound to a context object. */
export function bindSafeFetch(raw?: typeof fetch): StandaloneFetch {
  const fn = raw ?? fetch;
  return (input, init) => fn(input, init);
}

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

export async function runStatementChunks(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
  for (let i = 0; i < statements.length; i += D1_STATEMENT_CHUNK_SIZE) {
    const chunk = statements.slice(i, i + D1_STATEMENT_CHUNK_SIZE);
    await db.batch(chunk);
  }
}

async function formatHttpError(response: Response, url: string): Promise<Error> {
  let snippet = "";
  try {
    const raw = (await response.text()).replace(/\s+/g, " ").trim();
    if (raw) snippet = `: ${raw.slice(0, ERROR_SNIPPET_LIMIT)}`;
  } catch {
    // Ignore unreadable error bodies; status and URL are still reported.
  }
  return new Error(`HTTP ${response.status} from ${url}${snippet}`);
}

export async function fetchText(
  fetchImpl: StandaloneFetch,
  url: string,
  headers: Record<string, string> = {},
): Promise<string> {
  const response = await fetchImpl(url, {
    headers: { accept: "text/html", "user-agent": "nyc-rentals-ingest/1.0", ...headers },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw await formatHttpError(response, url);
  }
  return response.text();
}

async function readJsonResponse<T>(response: Response, url: string): Promise<T> {
  if (!response.ok) {
    throw await formatHttpError(response, url);
  }
  try {
    return (await response.json()) as T;
  } catch (err) {
    throw new Error(`Invalid JSON from ${url}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function fetchJson<T>(fetchImpl: StandaloneFetch, url: string): Promise<T> {
  const response = await fetchImpl(url, {
    headers: { accept: "application/json", "user-agent": "nyc-rentals-ingest/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  return readJsonResponse<T>(response, url);
}

export async function postJson<T>(
  fetchImpl: StandaloneFetch,
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "nyc-rentals-ingest/1.0", ...headers },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    body: JSON.stringify(body),
  });
  return readJsonResponse<T>(response, url);
}
