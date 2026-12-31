import { SPATIAL_BUCKET_SCALE } from "../api/query-helpers";
import { runHousingAnywhereNyc } from "./housinganywhere";
import { runHpdBuildingRecord } from "./hpd-building-record";
import {
  BOROUGH_BY_CODE,
  buildSocrataUrl,
  fetchJson,
  makeBbl,
  type PipelineHandler,
  runStatementChunks,
  toFiniteNumber,
} from "./pipeline-helpers";

const NYCHDC_RERENTALS_PAGE_URL = "https://www.nychdc.com/find-re-rentals";
const NYCHDC_RERENTALS_API = "https://www.nychdc.com/api/re-rentals";
const NYCHDC_MAX_PAGES = 10;
const HOUSING_CONNECT_URL = "https://data.cityofnewyork.us/resource/vy5i-a666.json?$limit=250";
const CITIBIKE_GBFS_URL = "https://gbfs.citibikenyc.com/gbfs/en/station_information.json";
const ACRIS_MASTER_BASE = "https://data.cityofnewyork.us/resource/bnx9-e6tj.json";
const ACRIS_LEGALS_BASE = "https://data.cityofnewyork.us/resource/8h5j-fqxa.json";

const WORKER_BATCH_LIMIT = 250;
// Keeps Socrata $where IN(...) query length safely below URL limits and matches master fetch size.
const MAX_ACRIS_DEEDS_PER_RUN = 50;

const BOROUGH_ALIASES: Record<string, string> = {
  manhattan: "Manhattan",
  mn: "Manhattan",
  "new york": "Manhattan",
  bronx: "Bronx",
  bx: "Bronx",
  "the bronx": "Bronx",
  brooklyn: "Brooklyn",
  bk: "Brooklyn",
  kings: "Brooklyn",
  queens: "Queens",
  qn: "Queens",
  "staten island": "Staten Island",
  si: "Staten Island",
  richmond: "Staten Island",
};

function normalizeBorough(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  return BOROUGH_ALIASES[cleaned] ?? BOROUGH_BY_CODE[cleaned] ?? null;
}

function toNonEmptyString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractZip(text: string | null): string | null {
  if (!text) return null;
  // Matches 5-digit NYC ZIP codes (10000-11999, e.g., 10036, 11212).
  const match = text.match(/\b(1[01]\d{3})\b/);
  return match?.[1] ?? null;
}

function resolveSafeUrl(raw: unknown, base: string): string | null {
  const value = toNonEmptyString(raw);
  if (!value) return null;
  try {
    return new URL(value, base).toString();
  } catch {
    return null;
  }
}

function isSafeSoqlTimestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?)?$/.test(value);
}

function isSafeDocId(value: string): boolean {
  return /^[A-Za-z0-9_-]{4,32}$/.test(value);
}

interface NychdcApiResponse {
  json?: Array<Record<string, unknown>>;
  pagination?: { "page-count"?: number; "total-results"?: number };
}

const runNychdcRerentals: PipelineHandler = async (ctx) => {
  const properties: Array<Record<string, unknown>> = [];
  let pagesToRead = 1;

  for (let page = 1; page <= pagesToRead; page += 1) {
    const payload = await fetchJson<NychdcApiResponse | null>(
      ctx.fetchImpl,
      `${NYCHDC_RERENTALS_API}?current-page=${page}`,
    );
    const pageItems =
      payload && typeof payload === "object" && Array.isArray(payload.json)
        ? payload.json.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
        : [];
    properties.push(...pageItems);
    if (page === 1 && payload && typeof payload === "object") {
      const detected = toFiniteNumber(payload.pagination?.["page-count"]);
      if (detected !== null && detected >= 1) pagesToRead = Math.min(Math.round(detected), NYCHDC_MAX_PAGES);
    }
  }

  const retrievedOn = ctx.nowIso.slice(0, 10);

  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;
  const seenNids = new Set<string>();

  for (const raw of properties) {
    const nid = toNonEmptyString(String(raw.nid ?? ""));
    if (!nid || seenNids.has(nid)) {
      recordsSkipped += 1;
      continue;
    }
    seenNids.add(nid);

    const title = toNonEmptyString(raw.title) ?? `NYCHDC Property ${nid}`;
    const address = toNonEmptyString(raw.address);
    const borough = normalizeBorough(raw.borough);
    const zip = extractZip(address);
    const pdfUrl = resolveSafeUrl(raw.pdf, "https://www.nychdc.com");
    const ctaUrl = resolveSafeUrl(raw.cta, "https://www.nychdc.com");

    recordsUpserted += 1;
    if (ctx.dryRun) continue;

    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO affordable_pathways (
             pathway_id, bbl, pathway_kind, project_name, address_raw, borough, zip,
             nychdc_rerental, open_now, waiting_list, lottery_url, notice_pdf_url, source_url, retrieved_on
           ) VALUES (?, NULL, 'nychdc-rerental', ?, ?, ?, ?, 1, 1, 0, ?, ?, ?, ?)
           ON CONFLICT(pathway_id) DO UPDATE SET
             project_name = excluded.project_name,
             address_raw = excluded.address_raw,
             borough = excluded.borough,
             zip = excluded.zip,
             open_now = excluded.open_now,
             lottery_url = excluded.lottery_url,
             notice_pdf_url = excluded.notice_pdf_url,
             retrieved_on = excluded.retrieved_on`,
        )
        .bind(
          `nychdc:${nid}`,
          title,
          address,
          borough,
          zip,
          ctaUrl ?? pdfUrl ?? NYCHDC_RERENTALS_PAGE_URL,
          pdfUrl,
          NYCHDC_RERENTALS_PAGE_URL,
          retrievedOn,
        ),
    );
  }

  if (!ctx.dryRun && statements.length > 0) {
    await runStatementChunks(ctx.db, statements);
  }

  return {
    recordsFetched: properties.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { lastCount: seenNids.size, pagesRead: pagesToRead },
    summary: `Synced ${seenNids.size} NYCHDC re-rental properties across ${pagesToRead} ${pagesToRead === 1 ? "page" : "pages"}.`,
    sourceTable: "affordable_pathways",
    sourceTitle: "NYCHDC Find Re-Rentals",
    sourceUrl: NYCHDC_RERENTALS_PAGE_URL,
  };
};

const runHousingConnectLotteries: PipelineHandler = async (ctx) => {
  const rows = await fetchJson<Array<Record<string, unknown>>>(ctx.fetchImpl, HOUSING_CONNECT_URL);
  const retrievedOn = ctx.nowIso.slice(0, 10);
  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;

  for (const row of rows) {
    const lotteryId = toNonEmptyString(row.lottery_id);
    if (!lotteryId) {
      recordsSkipped += 1;
      continue;
    }

    const projectName = toNonEmptyString(row.lottery_name) ?? `Housing Connect #${lotteryId}`;
    const borough = normalizeBorough(row.borough);
    const zip = toNonEmptyString(row.postcode);
    const totalUnits = toFiniteNumber(row.unit_count);
    const endDate = toNonEmptyString(row.lottery_end_date)?.slice(0, 10) ?? null;
    const openNow = endDate ? (endDate >= retrievedOn ? 1 : 0) : 1;

    recordsUpserted += 1;
    if (ctx.dryRun) continue;

    // The city publishes no address or BBL here, so an update leaves the stored ones alone.
    // A missing unit count stays NULL, because 0 would claim that there are none.
    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO affordable_pathways (
             pathway_id, pathway_kind, project_name, borough, zip,
             eli_units, vli_units, li_units, mi_units, mid_units, total_affordable_units,
             lottery_url, lottery_end_date, open_now, waiting_list, source_url, retrieved_on
           ) VALUES (?, 'open-lottery', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
           ON CONFLICT(pathway_id) DO UPDATE SET
             project_name = excluded.project_name,
             borough = excluded.borough,
             zip = excluded.zip,
             eli_units = excluded.eli_units,
             vli_units = excluded.vli_units,
             li_units = excluded.li_units,
             mi_units = excluded.mi_units,
             mid_units = excluded.mid_units,
             total_affordable_units = excluded.total_affordable_units,
             lottery_url = excluded.lottery_url,
             lottery_end_date = excluded.lottery_end_date,
             open_now = excluded.open_now,
             retrieved_on = excluded.retrieved_on`,
        )
        .bind(
          `hc:${lotteryId}`,
          projectName,
          borough,
          zip,
          toFiniteNumber(row.applied_income_ami_ext_low),
          toFiniteNumber(row.applied_income_ami_very_low),
          toFiniteNumber(row.applied_income_ami_low),
          toFiniteNumber(row.applied_income_ami_moderate),
          toFiniteNumber(row.applied_income_ami_middle),
          totalUnits,
          `https://housingconnect.nyc.gov/PublicWeb/details/${lotteryId}`,
          endDate,
          openNow,
          HOUSING_CONNECT_URL,
          retrievedOn,
        ),
    );
  }

  if (!ctx.dryRun && statements.length > 0) {
    await runStatementChunks(ctx.db, statements);
  }

  return {
    recordsFetched: rows.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { lastSyncedOn: retrievedOn },
    summary: `Synced ${recordsUpserted} NYC Housing Connect lottery rows.`,
    sourceTable: "affordable_pathways",
    sourceTitle: "NYC Housing Connect Lotteries (Socrata vy5i-a666)",
    sourceUrl: HOUSING_CONNECT_URL,
  };
};

const runCitibikeStations: PipelineHandler = async (ctx) => {
  const payload = await fetchJson<{ data?: { stations?: Array<Record<string, unknown>> } }>(
    ctx.fetchImpl,
    CITIBIKE_GBFS_URL,
  );
  const allStations = payload.data?.stations ?? [];
  const startOffset =
    typeof ctx.cursor?.offset === "number" && Number.isInteger(ctx.cursor.offset) && ctx.cursor.offset >= 0
      ? ctx.cursor.offset
      : 0;
  const effectiveOffset = startOffset >= allStations.length ? 0 : startOffset;
  const batch = allStations.slice(effectiveOffset, effectiveOffset + WORKER_BATCH_LIMIT);
  const retrievedOn = ctx.nowIso.slice(0, 10);

  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;

  for (const station of batch) {
    const stationId = toNonEmptyString(station.station_id);
    const name = toNonEmptyString(station.name);
    const lat = toFiniteNumber(station.lat);
    const lon = toFiniteNumber(station.lon);
    if (!stationId || !name || lat === null || lon === null) {
      recordsSkipped += 1;
      continue;
    }

    const capacity = toFiniteNumber(station.capacity);
    recordsUpserted += 1;
    if (ctx.dryRun) continue;

    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO transit_stops (
             stop_id, mode, name, agency, capacity, lines_json, lines_search,
             latitude, longitude, lat_bucket, lon_bucket, retrieved_on
           ) VALUES (?, 'citibike', ?, 'Citi Bike', ?, '["Citi Bike"]', '|CITI BIKE|', ?, ?, ?, ?, ?)
           ON CONFLICT(stop_id) DO UPDATE SET
             name = excluded.name,
             capacity = excluded.capacity,
             latitude = excluded.latitude,
             longitude = excluded.longitude,
             lat_bucket = excluded.lat_bucket,
             lon_bucket = excluded.lon_bucket,
             retrieved_on = excluded.retrieved_on`,
        )
        .bind(
          `citibike:${stationId}`,
          name,
          capacity,
          lat,
          lon,
          Math.floor(lat * SPATIAL_BUCKET_SCALE),
          Math.floor(lon * SPATIAL_BUCKET_SCALE),
          retrievedOn,
        ),
    );
  }

  if (!ctx.dryRun && statements.length > 0) {
    await runStatementChunks(ctx.db, statements);
  }

  // Wrap cursor back to 0 once the final slice of the GBFS station list is reached.
  const nextOffset = effectiveOffset + batch.length >= allStations.length ? 0 : effectiveOffset + batch.length;

  return {
    recordsFetched: batch.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { offset: nextOffset, totalStations: allStations.length },
    summary: `Synced ${recordsUpserted} Citi Bike GBFS stations (offset ${effectiveOffset}/${allStations.length}).`,
    sourceTable: "transit_stops",
    sourceTitle: "Citi Bike GBFS Station Information",
    sourceUrl: CITIBIKE_GBFS_URL,
  };
};

const runAcrisRecentDeeds: PipelineHandler = async (ctx) => {
  const defaultSince = new Date(Date.parse(ctx.nowIso) - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 19);
  const rawCursor =
    typeof ctx.cursor?.sinceTimestamp === "string"
      ? ctx.cursor.sinceTimestamp
      : typeof ctx.cursor?.sinceDate === "string"
        ? ctx.cursor.sinceDate
        : defaultSince;
  const sinceTimestamp = isSafeSoqlTimestamp(rawCursor) ? rawCursor : defaultSince;
  const comparator = typeof ctx.cursor?.sinceTimestamp === "string" ? ">" : ">=";

  const masterUrl = buildSocrataUrl(ACRIS_MASTER_BASE, {
    $select: "document_id,recorded_datetime",
    $where: `doc_type='DEED' AND recorded_datetime ${comparator} '${sinceTimestamp}'`,
    $order: "recorded_datetime ASC",
    $limit: String(MAX_ACRIS_DEEDS_PER_RUN),
  });
  const masters = await fetchJson<Array<{ document_id?: string; recorded_datetime?: string }>>(
    ctx.fetchImpl,
    masterUrl,
  );

  const dateByDoc = new Map<string, string>();
  let latestTimestamp = sinceTimestamp;
  for (const row of masters) {
    const docId = toNonEmptyString(row.document_id);
    const recordedAt = toNonEmptyString(row.recorded_datetime);
    if (!docId || !isSafeDocId(docId) || !recordedAt) continue;
    dateByDoc.set(docId, recordedAt.slice(0, 10));
    if (recordedAt > latestTimestamp) latestTimestamp = recordedAt;
  }

  const docIds = [...dateByDoc.keys()];
  if (docIds.length === 0) {
    return {
      recordsFetched: 0,
      recordsUpserted: 0,
      recordsSkipped: 0,
      nextCursor: { sinceTimestamp: latestTimestamp },
      summary: `No new ACRIS deeds since ${sinceTimestamp}.`,
      sourceTable: "building_attributes_and_freshness",
      sourceTitle: "NYC ACRIS Real Property Master & Legals (Socrata)",
      sourceUrl: ACRIS_MASTER_BASE,
    };
  }

  const inClause = docIds.map((id) => `'${id}'`).join(",");
  const legalsUrl = buildSocrataUrl(ACRIS_LEGALS_BASE, {
    $select: "document_id,borough,block,lot",
    $where: `document_id in(${inClause})`,
    $limit: "500",
  });
  const legals = await fetchJson<Array<{ document_id?: string; borough?: string; block?: string; lot?: string }>>(
    ctx.fetchImpl,
    legalsUrl,
  );

  const retrievedOn = ctx.nowIso.slice(0, 10);
  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;

  for (const legal of legals) {
    const bbl = makeBbl(legal.borough, legal.block, legal.lot);
    const docId = legal.document_id ?? null;
    const recordedDate = docId ? dateByDoc.get(docId) : null;
    if (!bbl || !docId || !recordedDate) {
      recordsSkipped += 1;
      continue;
    }

    recordsUpserted += 1;
    if (ctx.dryRun) continue;

    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO building_attributes_and_freshness (
             bbl, last_deed_date, deed_document_id, new_deed_flag, source_url, retrieved_on
           ) VALUES (?, ?, ?, 1, ?, ?)
           ON CONFLICT(bbl) DO UPDATE SET
             last_deed_date = CASE
               WHEN building_attributes_and_freshness.last_deed_date IS NULL
                 OR excluded.last_deed_date > building_attributes_and_freshness.last_deed_date
               THEN excluded.last_deed_date
               ELSE building_attributes_and_freshness.last_deed_date
             END,
             deed_document_id = excluded.deed_document_id,
             new_deed_flag = 1,
             retrieved_on = excluded.retrieved_on`,
        )
        .bind(bbl, recordedDate, docId, ACRIS_MASTER_BASE, retrievedOn),
    );
  }

  if (!ctx.dryRun && statements.length > 0) {
    await runStatementChunks(ctx.db, statements);
  }

  return {
    recordsFetched: legals.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { sinceTimestamp: latestTimestamp },
    summary: `Updated last_deed_date for ${recordsUpserted} BBLs from ${docIds.length} ACRIS deeds.`,
    sourceTable: "building_attributes_and_freshness",
    sourceTitle: "NYC ACRIS Real Property Master & Legals (Socrata)",
    sourceUrl: ACRIS_MASTER_BASE,
  };
};

export const PIPELINE_HANDLERS: Record<string, PipelineHandler> = {
  "nychdc-rerentals": runNychdcRerentals,
  "housing-connect-lotteries": runHousingConnectLotteries,
  "citibike-stations": runCitibikeStations,
  "hpd-building-record": runHpdBuildingRecord,
  "acris-recent-deeds": runAcrisRecentDeeds,
  "housinganywhere-nyc": runHousingAnywhereNyc,
};
