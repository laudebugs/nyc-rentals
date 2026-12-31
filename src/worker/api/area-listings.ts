import type { AreaListingItem, AreaListingsResponse } from "../../shared/types";
import { badRequest, jsonResponse, parseOptionalIntParam, parseOptionalMonthParam } from "./http";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export async function handleAreaListings(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const minRent = parseOptionalIntParam(params, "minRent", { min: 0 });
  if (!minRent.ok) return badRequest(minRent.error);
  const maxRent = parseOptionalIntParam(params, "maxRent", { min: 0 });
  if (!maxRent.ok) return badRequest(maxRent.error);
  if (minRent.value !== null && maxRent.value !== null && minRent.value > maxRent.value) {
    return badRequest("Invalid rent range: minRent cannot exceed maxRent");
  }
  const beds = parseOptionalIntParam(params, "beds", { min: 0, max: 6 });
  if (!beds.ok) return badRequest(beds.error);
  const moveInMonth = parseOptionalMonthParam(params, "moveInMonth");
  if (!moveInMonth.ok) return badRequest(moveInMonth.error);
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return badRequest(limit.error);
  const offset = parseOptionalIntParam(params, "offset", { min: 0 });
  if (!offset.ok) return badRequest(offset.error);

  const borough = params.get("borough")?.trim() || null;
  const q = params.get("q")?.trim() || null;

  const clauses = ["bbl IS NULL", "billing_bbl IS NULL", "geo_valid = 1", "status = 'active'"];
  const binds: unknown[] = [];

  if (borough) {
    clauses.push("LOWER(borough) = LOWER(?)");
    binds.push(borough);
  }
  if (q) {
    const like = `%${q.toLowerCase()}%`;
    clauses.push("(LOWER(address_raw) LIKE ? OR LOWER(address_normalised) LIKE ? OR zip = ?)");
    binds.push(like, like, q);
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

  const whereSql = `WHERE ${clauses.join(" AND ")}`;
  const effectiveLimit = limit.value ?? DEFAULT_LIMIT;
  const effectiveOffset = offset.value ?? 0;

  const [countRow, rows] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS total FROM listings ${whereSql}`)
      .bind(...binds)
      .first<{ total: number }>(),
    db
      .prepare(
        `SELECT listing_key, platform_id, listing_url, address_raw, borough, zip, rent, beds, baths, sqft,
                lister_name, lister_role, apply_url, available_date, available_immediate, move_out_date,
                fees_as_stated, status
         FROM listings
         ${whereSql}
         ORDER BY available_date ASC, rent ASC
         LIMIT ? OFFSET ?`,
      )
      .bind(...binds, effectiveLimit, effectiveOffset)
      .all<Record<string, unknown>>(),
  ]);

  const listings: AreaListingItem[] = (rows.results ?? []).map((row) => ({
    listingKey: String(row.listing_key),
    platformId: String(row.platform_id),
    listingUrl: String(row.listing_url),
    addressRaw: row.address_raw == null ? null : String(row.address_raw),
    borough: row.borough == null ? null : String(row.borough),
    zip: row.zip == null ? null : String(row.zip),
    rent: row.rent == null ? null : Number(row.rent),
    beds: row.beds == null ? null : Number(row.beds),
    baths: row.baths == null ? null : Number(row.baths),
    sqft: row.sqft == null ? null : Number(row.sqft),
    listerName: row.lister_name == null ? null : String(row.lister_name),
    listerRole: String(row.lister_role ?? "unknown"),
    applyUrl: row.apply_url == null ? null : String(row.apply_url),
    availableDate: row.available_date == null ? null : String(row.available_date),
    availableImmediate: Number(row.available_immediate) === 1,
    moveOutDate: row.move_out_date == null ? null : String(row.move_out_date),
    feesAsStated: row.fees_as_stated == null ? null : String(row.fees_as_stated),
    status: String(row.status ?? "active"),
  }));

  const payload: AreaListingsResponse = {
    total: countRow?.total ?? 0,
    limit: effectiveLimit,
    offset: effectiveOffset,
    listings,
  };
  return jsonResponse(payload, { omitBody });
}
