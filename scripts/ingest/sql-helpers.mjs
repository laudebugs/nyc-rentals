import { createHash } from "node:crypto";
import { createReadStream, existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const DEFAULT_CHUNK_SIZE = 2000;

export function stableId(prefix, key) {
  return `${prefix}_${createHash("sha256").update(String(key)).digest("hex").slice(0, 12)}`;
}

export function parseOptionalInt(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : null;
}

export function parseIsoDate(raw) {
  if (!raw) return null;
  const match = String(raw)
    .trim()
    .match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

export function subtractMonthsIso(referenceDate, months) {
  const [year, month, day] = referenceDate.split("-").map(Number);
  const totalMonths = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, daysInTargetMonth))).toISOString().slice(0, 10);
}

export async function readJsonlIfExists(filePath) {
  if (!existsSync(filePath)) return [];
  const rows = [];
  for await (const row of readJsonl(filePath)) rows.push(row);
  return rows;
}

export function getDefaultResearchDir() {
  return process.env.NYC_RENTALS_RESEARCH_DIR ?? join(homedir(), "git/research/nyc-rentals");
}

/** The loader runs every file in the folder, so a chunk that a longer, earlier run left behind would load old rows. */
function removeOldChunks(outDir, prefix) {
  for (const name of readdirSync(outDir)) {
    const isChunkOfPrefix = name.startsWith(`${prefix}-`) && /^\d{4}\.sql$/.test(name.slice(prefix.length + 1));
    if (isChunkOfPrefix) rmSync(join(outDir, name));
  }
}

/** Replaces the chunk files of `prefix` in `outDir` with these rows. Returns the number of files written. */
export function writeSqlChunks(outDir, prefix, table, rows, columns = null, chunkSize = DEFAULT_CHUNK_SIZE) {
  removeOldChunks(outDir, prefix);
  if (!rows.length) return 0;
  const cols = columns ?? Object.keys(rows[0]);
  let fileIndex = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    fileIndex += 1;
    const slice = rows.slice(i, i + chunkSize);
    const sql = `${slice.map((row) => buildInsertSql(table, cols, row)).join("\n")}\n`;
    writeFileSync(join(outDir, `${prefix}-${String(fileIndex).padStart(4, "0")}.sql`), sql, "utf8");
  }
  return fileIndex;
}

export async function* readJsonl(filePath) {
  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Number.POSITIVE_INFINITY });
  for await (const line of rl) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    yield JSON.parse(trimmed);
  }
}

export function sqlValue(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function buildInsertSql(table, columns, row) {
  const values = columns.map((col) => sqlValue(row[col])).join(", ");
  return `INSERT OR REPLACE INTO ${table} (${columns.join(", ")}) VALUES (${values});`;
}

export function normalizeEntityName(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .toUpperCase()
    .replaceAll("&", " AND ")
    .replaceAll(".", "")
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\b(LLC|INC|INCORPORATED|CORP|CORPORATION|LTD|LIMITED|CO|LP|LLP)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
