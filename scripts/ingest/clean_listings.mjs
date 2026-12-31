const IMMEDIATE_DATE_RE = /^(?:now|asap|immediate|immediately|available(?:\s+(?:now|immediately|asap))?|for\s+rent)$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LONDON_HQ_RE = /2\s+dyott\s+st|\blondon\b/i;

export function normalizeAvailableDate(rawDate, snapshotDate) {
  if (!rawDate || typeof rawDate !== "string") {
    return { availableDate: null, availableImmediate: 0 };
  }
  const trimmed = rawDate.trim();
  if (ISO_DATE_RE.test(trimmed)) {
    return { availableDate: trimmed, availableImmediate: 0 };
  }
  if (IMMEDIATE_DATE_RE.test(trimmed)) {
    return { availableDate: snapshotDate, availableImmediate: 1 };
  }
  return { availableDate: null, availableImmediate: 0 };
}

export function isInvalidUhomesGeo(listing) {
  return listing?.platformId === "uhomes" && LONDON_HQ_RE.test(String(listing?.addressRaw || ""));
}

/**
 * Cleans one SCHEMA3 listing record for D1 storage:
 * - Joins condo lots via COALESCE(billingBbl, bbl).
 * - Preserves unmatched (bbl: null) listings for the area feed.
 * - Flags London-HQ uhomes rows with bbl = null and geo_valid = 0.
 * - Normalizes "now"/"asap" availableDate values to snapshotDate with available_immediate = 1.
 */
export function cleanListingRow(listing, validBbls, fallbackSnapshotDate = "2026-12-30") {
  const snapshotDate = listing.lastSeen || listing.firstSeen || fallbackSnapshotDate;
  const badGeo = isInvalidUhomesGeo(listing);
  const candidateBbl = badGeo ? null : listing.billingBbl || listing.bbl || null;
  const joinedBbl = candidateBbl && (!validBbls || validBbls.has(candidateBbl)) ? candidateBbl : null;
  const { availableDate, availableImmediate } = normalizeAvailableDate(listing.availableDate, snapshotDate);

  const rentNum = Number(listing.rent);
  const rent = Number.isFinite(rentNum) && rentNum > 0 ? Math.round(rentNum) : null;
  const sqftNum =
    listing.sqft !== null && listing.sqft !== undefined && listing.sqft !== "" ? Number(listing.sqft) : null;
  const sqft = sqftNum !== null && Number.isFinite(sqftNum) && sqftNum > 0 ? Math.round(sqftNum) : null;

  return {
    listing_key: String(listing.listingKey),
    platform_id: String(listing.platformId),
    platform_listing_id: listing.platformListingId ? String(listing.platformListingId) : null,
    listing_url: String(listing.listingUrl),
    bbl: joinedBbl,
    raw_bbl: badGeo ? null : (listing.bbl ?? null),
    billing_bbl: badGeo ? null : (listing.billingBbl ?? null),
    bin: badGeo ? null : (listing.bin ?? null),
    geo_valid: badGeo ? 0 : 1,
    address_raw: listing.addressRaw ?? null,
    address_normalised: listing.addressNormalised ?? null,
    unit: listing.unit ?? null,
    borough: listing.borough ?? null,
    zip: listing.zip ?? null,
    rent,
    beds: listing.beds ?? null,
    baths: listing.baths ?? null,
    sqft,
    lister_name: listing.listerName ?? null,
    lister_contact: listing.listerContact ?? null,
    lister_role: listing.listerRole ?? "unknown",
    apply_url: listing.applyUrl ?? null,
    date_listed: listing.dateListed ?? null,
    available_date: availableDate,
    available_immediate: availableImmediate,
    move_out_date: listing.moveOutDate ?? null,
    fees_as_stated: listing.feesAsStated ?? null,
    availability_tier: listing.availabilityTier ?? "claimed",
    status: listing.status ?? "active",
    first_seen: listing.firstSeen ?? snapshotDate,
    last_seen: listing.lastSeen ?? snapshotDate,
    off_market_date: listing.offMarketDate ?? null,
    episode_count: Number(listing.episodeCount ?? 1),
  };
}

/**
 * Mutates `buildingRows` in place to attach observed rent statistics and listing counts.
 */
export function applyListingStatsToBuildings(buildingRows, cleanedListings) {
  const byBbl = new Map();
  for (const row of cleanedListings) {
    if (!row.bbl) continue;
    let bucket = byBbl.get(row.bbl);
    if (!bucket) {
      bucket = { rents: [], total: 0, active: 0, forwardDated: 0 };
      byBbl.set(row.bbl, bucket);
    }
    bucket.total += 1;
    if (row.status === "active") bucket.active += 1;
    if (row.move_out_date || (row.available_date && !row.available_immediate)) {
      bucket.forwardDated += 1;
    }
    if (row.rent !== null) bucket.rents.push(row.rent);
  }

  for (const bldg of buildingRows) {
    const stats = byBbl.get(bldg.bbl);
    if (!stats) continue;
    bldg.observed_listing_count = stats.total;
    bldg.active_listing_count = stats.active;
    bldg.forward_dated_count = stats.forwardDated;
    if (stats.rents.length > 0) {
      stats.rents.sort((a, b) => a - b);
      const mid = Math.floor(stats.rents.length / 2);
      bldg.observed_rent_min = stats.rents[0];
      bldg.observed_rent_max = stats.rents[stats.rents.length - 1];
      bldg.observed_rent_median =
        stats.rents.length % 2 === 1 ? stats.rents[mid] : Math.round((stats.rents[mid - 1] + stats.rents[mid]) / 2);
    }
  }
}
