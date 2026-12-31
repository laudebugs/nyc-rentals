import type { Bbox } from "../../shared/types";

export interface JsonResponseOptions {
  status?: number;
  omitBody?: boolean;
  cacheControl?: string;
  headers?: Record<string, string>;
}

const DEFAULT_READ_CACHE = "public, max-age=60";

export function jsonResponse(payload: unknown, options: JsonResponseOptions = {}): Response {
  const { status = 200, omitBody = false, cacheControl = DEFAULT_READ_CACHE, headers = {} } = options;
  return new Response(omitBody ? null : JSON.stringify(payload), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": status >= 400 ? "no-store" : cacheControl,
      ...headers,
    },
  });
}

export function badRequest(error: string, omitBody = false): Response {
  return jsonResponse({ error }, { status: 400, omitBody, cacheControl: "no-store" });
}

export function notFound(error: string, extra: Record<string, unknown> = {}, omitBody = false): Response {
  return jsonResponse({ error, ...extra }, { status: 404, omitBody, cacheControl: "no-store" });
}

export function methodNotAllowed(path: string, omitBody = false): Response {
  return jsonResponse(
    { error: "Method not allowed", path },
    { status: 405, omitBody, cacheControl: "no-store", headers: { allow: "GET, HEAD" } },
  );
}

export function parseBboxParam(raw: string | null): { ok: true; value: Bbox | null } | { ok: false; error: string } {
  if (raw === null || raw.trim() === "") return { ok: true, value: null };
  const parts = raw.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    return { ok: false, error: "Invalid bbox: expected west,south,east,north numeric coordinates" };
  }
  const [west, south, east, north] = parts as [number, number, number, number];
  if (west < -180 || east > 180 || south < -90 || north > 90 || west >= east || south >= north) {
    return { ok: false, error: "Invalid bbox bounds: ensure west < east and south < north within valid WGS84 range" };
  }
  return { ok: true, value: { west, south, east, north } };
}

function parseOptionalNumberParam(
  params: URLSearchParams,
  name: string,
  options: { integer: boolean; min?: number; max?: number },
): { ok: true; value: number | null } | { ok: false; error: string } {
  const raw = params.get(name);
  if (raw === null || raw.trim() === "") return { ok: true, value: null };
  const num = Number(raw);
  const valid = options.integer ? Number.isInteger(num) : Number.isFinite(num);
  if (!valid) {
    return { ok: false, error: `Invalid ${name}: expected ${options.integer ? "an integer" : "a number"}` };
  }
  if (options.min !== undefined && num < options.min) {
    return { ok: false, error: `Invalid ${name}: must be >= ${options.min}` };
  }
  if (options.max !== undefined && num > options.max) {
    return { ok: false, error: `Invalid ${name}: must be <= ${options.max}` };
  }
  return { ok: true, value: num };
}

export function parseOptionalIntParam(
  params: URLSearchParams,
  name: string,
  bounds: { min?: number; max?: number } = {},
): { ok: true; value: number | null } | { ok: false; error: string } {
  return parseOptionalNumberParam(params, name, { integer: true, ...bounds });
}

/** A list goes no deeper, so that nobody can page through the whole database. */
const DEEPEST_ROW = 5_000;

export const parseOffsetParam = (params: URLSearchParams) =>
  parseOptionalIntParam(params, "offset", { min: 0, max: DEEPEST_ROW });

export function parseOptionalFloatParam(
  params: URLSearchParams,
  name: string,
  bounds: { min?: number; max?: number } = {},
): { ok: true; value: number | null } | { ok: false; error: string } {
  return parseOptionalNumberParam(params, name, { integer: false, ...bounds });
}

export function parseOptionalBoolParam(
  params: URLSearchParams,
  name: string,
): { ok: true; value: boolean | null } | { ok: false; error: string } {
  const raw = params.get(name);
  if (raw === null || raw.trim() === "") return { ok: true, value: null };
  const lower = raw.trim().toLowerCase();
  if (lower === "true" || lower === "1") return { ok: true, value: true };
  if (lower === "false" || lower === "0") return { ok: true, value: false };
  return { ok: false, error: `Invalid ${name}: expected true or false` };
}

export function parseOptionalMonthParam(
  params: URLSearchParams,
  name: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  const raw = params.get(name);
  if (raw === null || raw.trim() === "") return { ok: true, value: null };
  const trimmed = raw.trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) {
    return { ok: false, error: `Invalid ${name}: expected YYYY-MM` };
  }
  return { ok: true, value: trimmed };
}

export function parseOptionalEnumParam(
  params: URLSearchParams,
  name: string,
  allowed: ReadonlySet<string>,
): { ok: true; value: string | null } | { ok: false; error: string } {
  const raw = params.get(name)?.trim().toLowerCase() || null;
  if (raw && !allowed.has(raw)) {
    return { ok: false, error: `Invalid ${name}: ${raw}` };
  }
  return { ok: true, value: raw };
}

/** Reads several choices divided by commas, such as `small,single-building`. */
export function parseOptionalEnumListParam(
  params: URLSearchParams,
  name: string,
  allowed: ReadonlySet<string>,
): { ok: true; value: string[] } | { ok: false; error: string } {
  const values = (params.get(name) ?? "")
    .toLowerCase()
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const unknown = values.find((value) => !allowed.has(value));
  if (unknown) return { ok: false, error: `Invalid ${name}: ${unknown}` };
  return { ok: true, value: values };
}

export function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
