import {
  assertMostStillListed,
  closeMissingListings,
  keepEndedEpisodes,
  loadActiveListingKeys,
  MARK_LISTING_SEEN_SQL,
} from "./listing-lifecycle";
import { dateInNewYork, type PipelineExecutionResult, runStatementChunks } from "./pipeline-helpers";

export type ListerRole = "manager" | "broker" | "lister" | "owner" | "unknown";

/** One listing as a source publishes it, before the shared fields (keys, dates, lifecycle) are added. */
export interface IngestedListing {
  platformListingId: string;
  listingUrl: string;
  addressRaw: string;
  unit?: string | null;
  zipHint?: string | null;
  /** Overrides the borough read from the address, for sources that name it apart from the address. */
  borough?: string | null;
  rent: number | null;
  beds: number | null;
  baths?: number | null;
  sqft?: number | null;
  availableDate?: string | null;
  moveOutDate?: string | null;
  dateListed?: string | null;
  listerName: string | null;
  listerContact?: string | null;
  /** Overrides the source's usual role, for channels where some posts come from a licensed broker. */
  listerRole?: ListerRole;
  applyUrl?: string | null;
  feesAsStated?: string | null;
}

/** What every listing of one source shares. */
export interface ListingSourceOptions {
  platformId: string;
  sourceTitle: string;
  sourceUrl: string;
  listerRole: ListerRole;
  availabilityTier: "operator-confirmed" | "claimed";
  /** True only when the source was read in full, so a missing listing has left the market. */
  closeMissing: boolean;
  nowIso: string;
  dryRun: boolean;
}

/** The NYC ZIP code of an address: the hint when the source gives one, else the first NYC ZIP in the text. */
export function extractNycZip(addressRaw: string, zipHint?: string | null): string | null {
  const trimmedHint = zipHint?.trim().slice(0, 5) || null;
  const candidate = trimmedHint ?? addressRaw.match(/\b(1[01]\d{3})\b/)?.[1] ?? null;
  if (!candidate || !/^\d{5}$/.test(candidate)) return null;
  return boroughForZip(candidate) ? candidate : null;
}

const BOROUGH_BY_ZIP3: Record<string, string> = {
  "100": "Manhattan",
  "101": "Manhattan",
  "102": "Manhattan",
  "103": "Staten Island",
  "104": "Bronx",
  "110": "Queens",
  "111": "Queens",
  "112": "Brooklyn",
  "113": "Queens",
  "114": "Queens",
  "116": "Queens",
};

/** The borough of an NYC ZIP code by its first three digits, or null outside the city. */
export function boroughForZip(zip: string): string | null {
  return BOROUGH_BY_ZIP3[zip.slice(0, 3)] ?? null;
}

function inferBorough(addressRaw: string, zip: string | null): string | null {
  const lower = addressRaw.toLowerCase();
  if (lower.includes("brooklyn")) return "Brooklyn";
  if (lower.includes("queens") || lower.includes("long island city") || lower.includes("astoria")) return "Queens";
  if (lower.includes("bronx")) return "Bronx";
  if (lower.includes("staten island")) return "Staten Island";
  if (lower.includes("manhattan") || lower.includes("new york")) return "Manhattan";
  return zip ? boroughForZip(zip) : null;
}

/**
 * A future move-out date marks a listing forward-dated, overriding the source's usual tier. A listing without a
 * move-in date counts as open now, because sources leave the date out on vacant homes.
 */
function buildListingUpsert(
  db: D1Database,
  options: ListingSourceOptions,
  listingKey: string,
  id: string,
  item: IngestedListing,
  today: string,
): D1PreparedStatement {
  const zip = extractNycZip(item.addressRaw, item.zipHint);
  const borough = item.borough ?? inferBorough(item.addressRaw, zip);
  const addressNormalised = item.addressRaw.replace(/\s+/g, " ").trim().toUpperCase();
  const availableImmediate = !item.availableDate || item.availableDate <= today ? 1 : 0;
  const tier = item.moveOutDate ? "forward-dated" : options.availabilityTier;

  return db
    .prepare(
      `INSERT INTO listings (
         listing_key, platform_id, platform_listing_id, listing_url, bbl, geo_valid,
         address_raw, address_normalised, unit, borough, zip, rent, beds, baths, sqft,
         lister_name, lister_contact, lister_role, apply_url, date_listed, available_date, available_immediate,
         move_out_date, fees_as_stated, availability_tier, status, first_seen, last_seen, episode_count
       ) VALUES (?, ?, ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, 1)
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
         lister_contact = excluded.lister_contact,
         lister_role = excluded.lister_role,
         apply_url = excluded.apply_url,
         date_listed = excluded.date_listed,
         available_date = excluded.available_date,
         available_immediate = excluded.available_immediate,
         move_out_date = excluded.move_out_date,
         fees_as_stated = excluded.fees_as_stated,
         availability_tier = excluded.availability_tier,
         ${MARK_LISTING_SEEN_SQL}`,
    )
    .bind(
      listingKey,
      options.platformId,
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
      item.listerContact ?? null,
      item.listerRole ?? options.listerRole,
      item.applyUrl ?? null,
      item.dateListed ?? null,
      item.availableDate ?? null,
      availableImmediate,
      item.moveOutDate ?? null,
      item.feesAsStated ?? null,
      tier,
      today,
      today,
    );
}

/** Upserts one source's listings into `listings`, recording when each listing appears and when it leaves. */
export async function syncIngestedListings(
  db: D1Database,
  listings: readonly IngestedListing[],
  options: ListingSourceOptions,
): Promise<PipelineExecutionResult> {
  const today = dateInNewYork(options.nowIso);
  const seenKeys = new Set<string>();
  const statements: D1PreparedStatement[] = [];
  let recordsSkipped = 0;

  for (const item of listings) {
    const id = item.platformListingId.trim();
    const listingKey = `${options.platformId}:${id}`;
    if (!id || !item.listingUrl || !item.addressRaw || seenKeys.has(listingKey)) {
      recordsSkipped += 1;
      continue;
    }
    seenKeys.add(listingKey);
    if (!options.dryRun) statements.push(buildListingUpsert(db, options, listingKey, id, item, today));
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
    recordsFetched: listings.length,
    recordsUpserted: seenKeys.size,
    recordsSkipped,
    nextCursor: { lastCount: seenKeys.size, syncedOn: today },
    summary: `Synced ${seenKeys.size} ${options.sourceTitle} listings.`,
    sourceTable: "listings",
    sourceTitle: options.sourceTitle,
    sourceUrl: options.sourceUrl,
  };
}
