import { type IngestedListing, syncIngestedListings } from "./listing-sync";
import type { PipelineExecutionResult } from "./pipeline-helpers";

// Dates up to 30 days in the past stay in the current/previous year rather than rolling forward ~11 months.
const RECENT_PAST_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const FAR_FUTURE_WRAP_MS = 335 * 24 * 60 * 60 * 1000;

/**
 * What an operator's page publishes. Operators give no lister contact, listing date or move-out date, and their own
 * unit page is also where a renter applies, so the sync stores it as the apply link.
 */
export type OperatorListing = Omit<IngestedListing, "applyUrl" | "listerContact" | "dateListed" | "moveOutDate">;

export function extractBalancedJson(text: string, startIndex: number): unknown {
  let start = startIndex;
  while (start < text.length && text[start] !== "{" && text[start] !== "[") {
    start += 1;
  }
  if (start >= text.length) {
    throw new Error("Expected JSON object or array start delimiter");
  }
  const stack: string[] = [text[start] === "{" ? "}" : "]"];
  let inString = false;
  let escaped = false;

  for (let i = start + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      stack.push("}");
    } else if (ch === "[") {
      stack.push("]");
    } else if (ch === "}" || ch === "]") {
      const expected = stack.pop();
      if (expected !== ch) {
        throw new Error(`Mismatched JSON delimiter '${ch}'`);
      }
      if (stack.length === 0) {
        return JSON.parse(text.slice(start, i + 1));
      }
    }
  }
  throw new Error("Unterminated embedded JSON payload");
}

export function* walkJson(value: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(value)) {
    for (const item of value) yield* walkJson(item);
    return;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    yield record;
    for (const child of Object.values(record)) {
      if (child && typeof child === "object") yield* walkJson(child);
    }
  }
}

export function extractJsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match = regex.exec(html);
  while (match !== null) {
    const raw = match[1]?.trim();
    if (raw) {
      try {
        blocks.push(JSON.parse(raw));
      } catch {
        // Ignore malformed JSON-LD blocks on unrelated page widgets.
      }
    }
    match = regex.exec(html);
  }
  return blocks;
}

function parseRoundedPositive(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[$,\s]/g, "");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  return null;
}

export function parseMoney(raw: unknown): number | null {
  return parseRoundedPositive(raw);
}

export function parseSqft(raw: unknown): number | null {
  return parseRoundedPositive(raw);
}

function parseLeadingNumber(raw: unknown, allowZero: boolean): number | null {
  const isValid = (n: number) => Number.isFinite(n) && (allowZero ? n >= 0 : n > 0);
  if (typeof raw === "number") return isValid(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const match = raw.match(/(\d+(?:\.\d+)?)/);
  if (!match?.[1]) return null;
  const parsed = Number(match[1]);
  return isValid(parsed) ? parsed : null;
}

export function parseBeds(raw: unknown): number | null {
  if (typeof raw === "string") {
    const lower = raw.toLowerCase();
    if (lower.includes("studio") || lower.includes("alcove")) return 0;
  }
  return parseLeadingNumber(raw, true);
}

export function parseBaths(raw: unknown): number | null {
  return parseLeadingNumber(raw, false);
}

export function parseIsoDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const datePart = raw.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart) && datePart !== "0001-01-01") {
    return datePart;
  }
  return null;
}

/** Resolves an operator's `MM/DD` availability date to the nearest plausible `YYYY-MM-DD` relative to `referenceIso`. */
export function nextOccurrenceMmDd(mmdd: string | null | undefined, referenceIso: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})$/.exec(mmdd?.trim() ?? "");
  if (!match?.[1] || !match[2]) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const ref = new Date(`${referenceIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(ref.getTime())) return null;

  const year = ref.getUTCFullYear();
  let candidate = new Date(Date.UTC(year, month - 1, day));
  if (candidate.getUTCMonth() !== month - 1 || candidate.getUTCDate() !== day) return null;

  if (ref.getTime() - candidate.getTime() > RECENT_PAST_WINDOW_MS) {
    candidate = new Date(Date.UTC(year + 1, month - 1, day));
  } else if (candidate.getTime() - ref.getTime() > FAR_FUTURE_WRAP_MS) {
    candidate = new Date(Date.UTC(year - 1, month - 1, day));
  }
  return candidate.toISOString().slice(0, 10);
}

/** Syncs a direct operator's units: the operator leases them itself, so each one is operator-confirmed. */
export function syncOperatorListings(
  db: D1Database,
  options: {
    platformId: string;
    sourceTitle: string;
    sourceUrl: string;
    listings: readonly OperatorListing[];
    nowIso: string;
    dryRun: boolean;
    closeMissing: boolean;
  },
): Promise<PipelineExecutionResult> {
  const { listings, ...source } = options;
  return syncIngestedListings(
    db,
    listings.map((item) => ({ ...item, applyUrl: item.listingUrl })),
    { ...source, listerRole: "manager", availabilityTier: "operator-confirmed" },
  );
}
