import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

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
