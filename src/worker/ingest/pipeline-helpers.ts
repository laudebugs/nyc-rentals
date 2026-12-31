import { createHash } from "node:crypto";

/**
 * Standalone fetch signature with `this: void` so TypeScript rejects method calls like `ctx.fetchImpl(...)`,
 * which throw `TypeError: Illegal invocation` against Cloudflare Workers' native `fetch`.
 */
export type StandaloneFetch = (this: void, input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface PipelineExecutionContext {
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
const ERROR_SNIPPET_MAX_CHARS = 160;
const ERROR_SNIPPET_MAX_BYTES = 1024;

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

/** The same day in an earlier year. 29 February becomes 28 February. */
export function yearsBefore(isoDate: string, years: number): string {
  const monthAndDay = isoDate.slice(5);
  return `${Number(isoDate.slice(0, 4)) - years}-${monthAndDay === "02-29" ? "02-28" : monthAndDay}`;
}

export const BOROUGH_CODE_BY_CITY_NAME = new Map(
  Object.entries(BOROUGH_BY_CODE).map(([code, name]) => [name.toUpperCase(), code]),
);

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

function buildHeaders(defaults: Record<string, string>, overrides: Record<string, string> = {}): Headers {
  const headers = new Headers(defaults);
  for (const [key, value] of Object.entries(overrides)) {
    headers.set(key, value);
  }
  return headers;
}

async function readBoundedErrorSnippet(response: Response): Promise<string> {
  try {
    if (response.body) {
      const reader = response.body.getReader();
      const { value } = await reader.read();
      await reader.cancel().catch(() => undefined);
      if (value) {
        return new TextDecoder().decode(value.subarray(0, ERROR_SNIPPET_MAX_BYTES)).replace(/\s+/g, " ").trim();
      }
      return "";
    }
    return (await response.text()).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

async function formatHttpError(response: Response, url: string): Promise<Error> {
  const raw = await readBoundedErrorSnippet(response);
  const snippet = raw ? `: ${raw.slice(0, ERROR_SNIPPET_MAX_CHARS)}` : "";
  return new Error(`HTTP ${response.status} from ${url}${snippet}`);
}

export async function fetchHtml(
  fetchImpl: StandaloneFetch,
  url: string,
  headers: Record<string, string> = {},
): Promise<string> {
  const response = await fetchImpl(url, {
    headers: buildHeaders({ accept: "text/html", "user-agent": "nyc-rentals-ingest/1.0" }, headers),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw await formatHttpError(response, url);
  }
  return response.text();
}

export async function fetchBytes(fetchImpl: StandaloneFetch, url: string): Promise<Uint8Array> {
  const response = await fetchImpl(url, {
    headers: buildHeaders({ "user-agent": "nyc-rentals-ingest/1.0" }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw await formatHttpError(response, url);
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function readJsonResponse<T>(response: Response, url: string): Promise<T> {
  if (!response.ok) {
    throw await formatHttpError(response, url);
  }
  try {
    return (await response.json()) as T;
  } catch (err) {
    throw new Error(`Invalid JSON from ${url}: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
  }
}

export async function fetchJson<T>(fetchImpl: StandaloneFetch, url: string): Promise<T> {
  const response = await fetchImpl(url, {
    headers: buildHeaders({ accept: "application/json", "user-agent": "nyc-rentals-ingest/1.0" }),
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
    headers: buildHeaders({ "content-type": "application/json", "user-agent": "nyc-rentals-ingest/1.0" }, headers),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    body: JSON.stringify(body),
  });
  return readJsonResponse<T>(response, url);
}

/**
 * Splits one line of a Socrata CSV file, such as `"649452",,"A"`. An empty column gives an empty text.
 * It does not support a comma, a quote or a line break inside a value, so ask only for columns without them.
 */
function splitCsvLine(line: string): string[] {
  const fields = line.split(",");
  for (const [i, field] of fields.entries()) {
    if (field === "") continue;
    const value = field.slice(1, -1);
    if (field !== `"${value}"` || value.includes('"')) {
      throw new Error(`Unsupported CSV line: ${line.slice(0, ERROR_SNIPPET_MAX_CHARS)}`);
    }
    fields[i] = value;
  }
  return fields;
}

/** The line as an object by column name, without its empty columns, as in Socrata's JSON. */
function parseCsvRow(line: string, columns: string[]): Record<string, string> {
  const fields = splitCsvLine(line);
  if (fields.length !== columns.length) {
    throw new Error(
      `CSV line has ${fields.length} columns, not ${columns.length}: ${line.slice(0, ERROR_SNIPPET_MAX_CHARS)}`,
    );
  }
  const row: Record<string, string> = {};
  for (const [i, column] of columns.entries()) {
    const value = fields[i];
    if (value) row[column] = value;
  }
  return row;
}

/**
 * Yields the rows of a Socrata CSV answer in small groups while it arrives, so an answer of any length fits in memory.
 */
export async function* fetchCsvRows<Row>(
  fetchImpl: StandaloneFetch,
  url: string,
  timeoutMs: number,
): AsyncGenerator<Row[]> {
  const response = await fetchImpl(url, {
    headers: buildHeaders({ accept: "text/csv", "user-agent": "nyc-rentals-ingest/1.0" }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw await formatHttpError(response, url);
  if (!response.body) throw new Error(`Empty answer from ${url}`);

  let columns: string[] | null = null;
  let unfinishedLine = "";
  for await (const text of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (unfinishedLine + text).split("\n");
    unfinishedLine = lines.pop() ?? "";
    const rows: Row[] = [];
    for (const line of lines) {
      if (columns) rows.push(parseCsvRow(line, columns) as Row);
      else columns = splitCsvLine(line);
    }
    yield rows;
  }
  // Every line ends with a line break, so leftover text means that the answer was cut off.
  if (!columns || unfinishedLine !== "") throw new Error(`Incomplete CSV from ${url}`);
}
