import {
  assertMostStillListed,
  closeMissingListings,
  keepEndedEpisodes,
  loadActiveListingKeys,
  MARK_LISTING_SEEN_SQL,
} from "./listing-lifecycle";
import { dateInNewYork, type PipelineExecutionResult, runStatementChunks } from "./pipeline-helpers";

export const NYC_ZIP3_PREFIXES = new Set(["100", "101", "102", "103", "104", "110", "111", "112", "113", "114", "116"]);

// Dates up to 30 days in the past stay in the current/previous year rather than rolling forward ~11 months.
const RECENT_PAST_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const FAR_FUTURE_WRAP_MS = 335 * 24 * 60 * 60 * 1000;

export interface OperatorListing {
  platformListingId: string;
  listingUrl: string;
  addressRaw: string;
  unit?: string | null;
  zipHint?: string | null;
  rent: number | null;
  beds: number | null;
  baths?: number | null;
  sqft?: number | null;
  availableDate?: string | null;
  listerName: string;
  feesAsStated?: string | null;
}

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

function extractNycZip(addressRaw: string, zipHint?: string | null): string | null {
  const trimmedHint = zipHint?.trim().slice(0, 5) || null;
  const candidate = trimmedHint ?? addressRaw.match(/\b(1[01]\d{3})\b/)?.[1] ?? null;
  if (!candidate || !/^\d{5}$/.test(candidate)) return null;
  return NYC_ZIP3_PREFIXES.has(candidate.slice(0, 3)) ? candidate : null;
}

function inferBorough(addressRaw: string, zip: string | null): string | null {
  const lower = addressRaw.toLowerCase();
  if (lower.includes("brooklyn")) return "Brooklyn";
  if (lower.includes("queens") || lower.includes("long island city") || lower.includes("astoria")) return "Queens";
  if (lower.includes("bronx")) return "Bronx";
  if (lower.includes("staten island")) return "Staten Island";
  if (lower.includes("manhattan") || lower.includes("new york")) return "Manhattan";
  if (zip) {
    const p3 = zip.slice(0, 3);
    if (p3 === "100" || p3 === "101" || p3 === "102") return "Manhattan";
    if (p3 === "103") return "Staten Island";
    if (p3 === "104") return "Bronx";
    if (p3 === "112") return "Brooklyn";
    if (p3 === "110" || p3 === "111" || p3 === "113" || p3 === "114" || p3 === "116") return "Queens";
  }
  return null;
}

function buildOperatorUpsertStatement(
  db: D1Database,
  platformId: string,
  listingKey: string,
  id: string,
  item: OperatorListing,
  today: string,
): D1PreparedStatement {
  const zip = extractNycZip(item.addressRaw, item.zipHint);
  const borough = inferBorough(item.addressRaw, zip);
  const addressNormalised = item.addressRaw.replace(/\s+/g, " ").trim().toUpperCase();
  // Direct operators omit move-in dates on immediately vacant units, so absent dates default to immediate.
  const availableImmediate = !item.availableDate || item.availableDate <= today ? 1 : 0;

  return db
    .prepare(
      `INSERT INTO listings (
         listing_key, platform_id, platform_listing_id, listing_url, bbl, geo_valid,
         address_raw, address_normalised, unit, borough, zip, rent, beds, baths, sqft,
         lister_name, lister_role, apply_url, available_date, available_immediate,
         fees_as_stated, availability_tier, status, first_seen, last_seen, episode_count
       ) VALUES (?, ?, ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manager', ?, ?, ?, ?, 'operator-confirmed', 'active', ?, ?, 1)
       ON CONFLICT(listing_key) DO UPDATE SET
         listing_url = excluded.listing_url,
         address_raw = excluded.address_raw,
         address_normalised = excluded.address_normalised,
         unit = excluded.unit,
         borough = excluded.borough,
         zip = excluded.zip,
         rent = excluded.rent,
         beds = excluded.beds,
         baths = excluded.baths,
         sqft = excluded.sqft,
         lister_name = excluded.lister_name,
         apply_url = excluded.apply_url,
         available_date = excluded.available_date,
         available_immediate = excluded.available_immediate,
         fees_as_stated = excluded.fees_as_stated,
         availability_tier = 'operator-confirmed',
         ${MARK_LISTING_SEEN_SQL}`,
    )
    .bind(
      listingKey,
      platformId,
      id,
      item.listingUrl,
      item.addressRaw,
      addressNormalised,
      item.unit ?? null,
      borough,
      zip,
      item.rent,
      item.beds,
      item.baths ?? null,
      item.sqft ?? null,
      item.listerName,
      item.listingUrl,
      item.availableDate ?? null,
      availableImmediate,
      item.feesAsStated ?? null,
      today,
      today,
    );
}

export async function syncOperatorListings(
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
  const today = dateInNewYork(options.nowIso);
  const seenKeys = new Set<string>();
  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;

  for (const item of options.listings) {
    const id = item.platformListingId.trim();
    if (!id || !item.listingUrl || !item.addressRaw) {
      recordsSkipped += 1;
      continue;
    }
    const listingKey = `${options.platformId}:${id}`;
    if (seenKeys.has(listingKey)) {
      recordsSkipped += 1;
      continue;
    }
    seenKeys.add(listingKey);
    recordsUpserted += 1;
    if (!options.dryRun) {
      statements.push(buildOperatorUpsertStatement(db, options.platformId, listingKey, id, item, today));
    }
  }

  if (options.closeMissing) {
    const activeKeys = await loadActiveListingKeys(db, options.platformId);
    assertMostStillListed(options.platformId, seenKeys.size, activeKeys.size);
  }

  if (!options.dryRun && statements.length > 0) {
    const keysJson = JSON.stringify([...seenKeys]);
    await keepEndedEpisodes(db, keysJson);
    await runStatementChunks(db, statements);
    if (options.closeMissing) {
      await closeMissingListings(db, options.platformId, keysJson, today);
    }
  }

  return {
    recordsFetched: options.listings.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { lastCount: seenKeys.size, syncedOn: today },
    summary: `Synced ${recordsUpserted} ${options.sourceTitle} direct listings.`,
    sourceTable: "listings",
    sourceTitle: options.sourceTitle,
    sourceUrl: options.sourceUrl,
  };
}
