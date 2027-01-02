import type { AreaListingItem, AreaListingsResponse } from "../../shared/types";
import { appendAddressSearch } from "./address-search";
import {
  badRequest,
  jsonResponse,
  parseOffsetParam,
  parseOptionalEnumParam,
  parseOptionalIntParam,
  parseOptionalMonthParam,
} from "./http";
import { nullableNumber, nullableString, OPENING_WINDOW_KEYS, openingClause } from "./query-helpers";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
/** The address as written and as tidied, because a listing may hold either. */
const AREA_ADDRESS = "(COALESCE(address_raw, '') || ' ' || COALESCE(address_normalised, ''))";

const AREA_COLUMNS = `listing_key, platform_id, listing_url, address_raw, borough, zip, rent, beds, baths, sqft,
  lister_name, lister_role, apply_url, available_date, available_immediate, move_out_date, fees_as_stated, status`;

function mapAreaListingRow(row: Record<string, unknown>): AreaListingItem {
  return {
    listingKey: String(row.listing_key),
    platformId: String(row.platform_id),
    listingUrl: String(row.listing_url),
    addressRaw: nullableString(row.address_raw),
    borough: nullableString(row.borough),
    zip: nullableString(row.zip),
    rent: nullableNumber(row.rent),
    beds: nullableNumber(row.beds),
    baths: nullableNumber(row.baths),
    sqft: nullableNumber(row.sqft),
    listerName: nullableString(row.lister_name),
    listerRole: String(row.lister_role ?? "unknown"),
    applyUrl: nullableString(row.apply_url),
    availableDate: nullableString(row.available_date),
    availableImmediate: Number(row.available_immediate) === 1,
    moveOutDate: nullableString(row.move_out_date),
    feesAsStated: nullableString(row.fees_as_stated),
    status: String(row.status ?? "active"),
  };
}

type AreaFilter = { ok: true; whereSql: string; binds: unknown[] } | { ok: false; error: string };

function parseAreaFilter(params: URLSearchParams): AreaFilter {
  const minRent = parseOptionalIntParam(params, "minRent", { min: 0 });
  if (!minRent.ok) return minRent;
  const maxRent = parseOptionalIntParam(params, "maxRent", { min: 0 });
  if (!maxRent.ok) return maxRent;
  if (minRent.value !== null && maxRent.value !== null && minRent.value > maxRent.value) {
    return { ok: false, error: "Invalid rent range: minRent cannot exceed maxRent" };
  }
  const beds = parseOptionalIntParam(params, "beds", { min: 0, max: 6 });
  if (!beds.ok) return beds;
  const moveInMonth = parseOptionalMonthParam(params, "moveInMonth");
  if (!moveInMonth.ok) return moveInMonth;
  const opens = parseOptionalEnumParam(params, "opens", OPENING_WINDOW_KEYS);
  if (!opens.ok) return opens;

  const borough = params.get("borough")?.trim() || null;
  const neighborhood = params.get("neighborhood")?.trim() || null;
  const q = params.get("q")?.trim() || null;

  // `bbl IS NULL` captures every unmatched listing, including unmatched condo listings that kept a raw billing_bbl.
  const clauses = ["bbl IS NULL", "geo_valid = 1", "status = 'active'"];
  const binds: unknown[] = [];

  if (borough) {
    clauses.push("LOWER(borough) = LOWER(?)");
    binds.push(borough);
  }
  if (neighborhood) {
    clauses.push(`instr(LOWER(${AREA_ADDRESS}), ?) > 0`);
    binds.push(neighborhood.toLowerCase());
  }
  if (q) {
    appendAddressSearch(q, { addressSql: AREA_ADDRESS, zipSql: "zip" }, clauses, binds);
  }
  if (minRent.value !== null) {
    clauses.push("rent >= ?");
    binds.push(minRent.value);
  }
  if (maxRent.value !== null) {
    clauses.push("rent <= ?");
    binds.push(maxRent.value);
  }
  if (beds.value !== null) {
    clauses.push("ROUND(beds) = ?");
    binds.push(beds.value);
  }
  if (moveInMonth.value) {
    clauses.push("(substr(available_date, 1, 7) = ? OR substr(move_out_date, 1, 7) = ?)");
    binds.push(moveInMonth.value, moveInMonth.value);
  }

  if (opens.value) clauses.push(openingClause("", opens.value));

  return { ok: true, whereSql: `WHERE ${clauses.join(" AND ")}`, binds };
}

export async function handleAreaListings(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const filter = parseAreaFilter(params);
  if (!filter.ok) return badRequest(filter.error, omitBody);
  const { whereSql, binds } = filter;
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return badRequest(limit.error, omitBody);
  const offset = parseOffsetParam(params);
  if (!offset.ok) return badRequest(offset.error, omitBody);
  const effectiveLimit = limit.value ?? DEFAULT_LIMIT;
  const effectiveOffset = offset.value ?? 0;

  const [countRow, rows] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS total FROM listings ${whereSql}`)
      .bind(...binds)
      .first<{ total: number }>(),
    db
      .prepare(
        `SELECT ${AREA_COLUMNS}
         FROM listings
         ${whereSql}
         ORDER BY address_raw IS NULL AND borough IS NULL, available_date IS NULL, available_date ASC, rent ASC
         LIMIT ? OFFSET ?`,
      )
      .bind(...binds, effectiveLimit, effectiveOffset)
      .all<Record<string, unknown>>(),
  ]);

  const payload: AreaListingsResponse = {
    total: countRow?.total ?? 0,
    limit: effectiveLimit,
    offset: effectiveOffset,
    listings: (rows.results ?? []).map(mapAreaListingRow),
  };
  return jsonResponse(payload, { omitBody });
}

/** The homes to rent that no building is known for. The lately found ones come first. */
export async function findAreaHomes(
  params: URLSearchParams,
  db: D1Database,
  limit: number,
): Promise<AreaListingItem[]> {
  const filter = parseAreaFilter(params);
  if (!filter.ok) return [];
  const rows = await db
    .prepare(`SELECT ${AREA_COLUMNS} FROM listings ${filter.whereSql} ORDER BY first_seen DESC, listing_key LIMIT ?`)
    .bind(...filter.binds, limit)
    .all<Record<string, unknown>>();
  return (rows.results ?? []).map(mapAreaListingRow);
}
