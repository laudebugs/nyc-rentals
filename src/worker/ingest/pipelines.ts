interface PipelineExecutionContext {
  db: D1Database;
  fetchImpl: typeof fetch;
  dryRun: boolean;
  cursor: Record<string, unknown> | null;
  nowIso: string;
}

interface PipelineExecutionResult {
  recordsFetched: number;
  recordsUpserted: number;
  recordsSkipped: number;
  nextCursor: Record<string, unknown> | null;
  meta?: Record<string, unknown>;
}

type PipelineHandler = (ctx: PipelineExecutionContext) => Promise<PipelineExecutionResult>;

const BORO_NAMES: Record<string, string> = {
  MN: "Manhattan",
  MANHATTAN: "Manhattan",
  BK: "Brooklyn",
  BROOKLYN: "Brooklyn",
  QN: "Queens",
  QUEENS: "Queens",
  BX: "Bronx",
  BRONX: "Bronx",
  "THE BRONX": "Bronx",
  SI: "Staten Island",
  "STATEN ISLAND": "Staten Island",
};

const BORO_TO_CODE: Record<string, string> = {
  1: "1",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  MN: "1",
  MANHATTAN: "1",
  BX: "2",
  BRONX: "2",
  "THE BRONX": "2",
  BK: "3",
  BROOKLYN: "3",
  QN: "4",
  QUEENS: "4",
  SI: "5",
  "STATEN ISLAND": "5",
};

const NYCHDC_ENDPOINT = "https://www.nychdc.com/api/re-rentals";
const HOUSING_CONNECT_ENDPOINT = "https://data.cityofnewyork.us/resource/vy5i-a666.json";
const CITIBIKE_GBFS_ENDPOINT = "https://gbfs.citibikenyc.com/gbfs/en/station_information.json";
const HPD_VIOLATIONS_ENDPOINT = "https://data.cityofnewyork.us/resource/wvxf-dwi5.json";
const ACRIS_MASTER_ENDPOINT = "https://data.cityofnewyork.us/resource/bnx9-e6tj.json";
const ACRIS_LEGALS_ENDPOINT = "https://data.cityofnewyork.us/resource/8h5j-fqxa.json";
const MAX_NYCHDC_PAGES = 10;
const WORKER_BATCH_LIMIT = 250;
const SPATIAL_BUCKET_SCALE = 100;

function normalizeBorough(raw: unknown): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  return BORO_NAMES[trimmed.toUpperCase()] ?? trimmed;
}

function toIntOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function extractZip(raw: unknown): string | null {
  const match = String(raw ?? "").match(/\b(1[01]\d{3})\b/);
  return match?.[1] ?? null;
}

function composeBbl(boro: unknown, block: unknown, lot: unknown): string | null {
  const code =
    BORO_TO_CODE[
      String(boro ?? "")
        .trim()
        .toUpperCase()
    ];
  const b = toIntOrNull(block);
  const l = toIntOrNull(lot);
  if (!code || b === null || l === null || b < 0 || l < 0) return null;
  return `${code}${String(b).padStart(5, "0")}${String(l).padStart(4, "0")}`;
}

async function upsertDataSource(
  db: D1Database,
  sourceId: string,
  name: string,
  sourceUrl: string,
  recordCount: number,
  retrievedOn: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT OR REPLACE INTO data_sources (source_id, name, source_url, record_count, retrieved_on)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(sourceId, name, sourceUrl, recordCount, retrievedOn)
    .run();
}

async function fetchJson<T>(fetchImpl: typeof fetch, url: string): Promise<T> {
  const res = await fetchImpl(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status} for ${url}`);
  }
  return (await res.json()) as T;
}

async function runNychdcRerentals(ctx: PipelineExecutionContext): Promise<PipelineExecutionResult> {
  const today = ctx.nowIso.slice(0, 10);
  const items: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();
  let pageCount = 1;

  for (let page = 1; page <= Math.min(pageCount, MAX_NYCHDC_PAGES); page += 1) {
    const payload = await fetchJson<{
      pagination?: { "page-count"?: number };
      json?: Array<Record<string, unknown>>;
    }>(ctx.fetchImpl, `${NYCHDC_ENDPOINT}?current-page=${page}`);
    if (page === 1 && payload.pagination?.["page-count"]) {
      pageCount = Number(payload.pagination["page-count"]) || 1;
    }
    for (const raw of payload.json ?? []) {
      const nid = String(raw.nid ?? "").trim();
      if (!nid || seen.has(nid)) continue;
      seen.add(nid);
      items.push(raw);
    }
  }

  let upserted = 0;
  if (!ctx.dryRun) {
    for (const raw of items) {
      const nid = String(raw.nid);
      const addressRaw = raw.address ? String(raw.address).trim() : null;
      const pdfUrl = raw.pdf ? new URL(String(raw.pdf), "https://www.nychdc.com").toString() : null;
      const ctaUrl = raw.cta ? new URL(String(raw.cta), "https://www.nychdc.com").toString() : null;
      await ctx.db
        .prepare(
          `INSERT INTO affordable_pathways (
             pathway_id, bbl, pathway_kind, project_name, address_raw, borough, zip,
             nychdc_rerental, lottery_url, open_now, waiting_list, notice_pdf_url, source_url, retrieved_on
           ) VALUES (?, NULL, 'nychdc-rerental', ?, ?, ?, ?, 1, ?, 0, 0, ?, ?, ?)
           ON CONFLICT(pathway_id) DO UPDATE SET
             project_name = excluded.project_name,
             address_raw = excluded.address_raw,
             borough = excluded.borough,
             zip = excluded.zip,
             lottery_url = excluded.lottery_url,
             notice_pdf_url = excluded.notice_pdf_url,
             retrieved_on = excluded.retrieved_on`,
        )
        .bind(
          `hdc_live_${nid}`,
          raw.title ? String(raw.title).trim() : null,
          addressRaw,
          normalizeBorough(raw.borough),
          extractZip(addressRaw),
          ctaUrl ?? pdfUrl,
          pdfUrl,
          NYCHDC_ENDPOINT,
          today,
        )
        .run();
      upserted += 1;
    }
    await upsertDataSource(
      ctx.db,
      "nychdc-rerentals",
      "NYCHDC Active Re-Rentals",
      NYCHDC_ENDPOINT,
      items.length,
      today,
    );
  }

  return {
    recordsFetched: items.length,
    recordsUpserted: upserted,
    recordsSkipped: 0,
    nextCursor: null,
    meta: { pagesRead: Math.min(pageCount, MAX_NYCHDC_PAGES) },
  };
}

async function runHousingConnectLotteries(ctx: PipelineExecutionContext): Promise<PipelineExecutionResult> {
  const today = ctx.nowIso.slice(0, 10);
  const url = `${HOUSING_CONNECT_ENDPOINT}?$where=lottery_status='Active'&$limit=${WORKER_BATCH_LIMIT}`;
  const rows = await fetchJson<Array<Record<string, unknown>>>(ctx.fetchImpl, url);

  let upserted = 0;
  let skipped = 0;
  for (const row of rows) {
    const endDate = row.lottery_end_date ? String(row.lottery_end_date).slice(0, 10) : null;
    if (endDate && endDate < today) {
      skipped += 1;
      continue;
    }
    if (ctx.dryRun) continue;
    const lotteryId = String(row.lottery_id ?? "").trim();
    if (!lotteryId) {
      skipped += 1;
      continue;
    }
    const bbl = row.bbl ? String(row.bbl).trim() : null;
    const addressRaw = [row.house_number, row.street_name].filter(Boolean).join(" ").trim() || null;
    await ctx.db
      .prepare(
        `INSERT OR REPLACE INTO affordable_pathways (
           pathway_id, bbl, pathway_kind, project_name, address_raw, borough, zip,
           eli_units, vli_units, li_units, mi_units, mid_units,
           studio_units, br1_units, br2_units, br3_units, total_affordable_units,
           lottery_url, lottery_end_date, open_now, waiting_list, source_url, retrieved_on
         ) VALUES (?, ?, 'open-lottery', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
      )
      .bind(
        `lot_live_${lotteryId}`,
        bbl,
        row.lottery_name ? String(row.lottery_name).trim() : null,
        addressRaw,
        normalizeBorough(row.borough),
        row.address_zipcode ? String(row.address_zipcode).trim() : null,
        toIntOrNull(row.applied_income_ami_ext_low),
        toIntOrNull(row.applied_income_ami_very_low),
        toIntOrNull(row.applied_income_ami_low),
        toIntOrNull(row.applied_income_ami_moderate),
        toIntOrNull(row.applied_income_ami_middle),
        toIntOrNull(row.unit_distribution_studio),
        toIntOrNull(row.unit_distribution_1bed),
        toIntOrNull(row.unit_distribution_2bed),
        toIntOrNull(row.unit_distribution_3bed),
        toIntOrNull(row.unit_count),
        `https://housingconnect.nyc.gov/PublicWeb/details/${lotteryId}`,
        endDate,
        HOUSING_CONNECT_ENDPOINT,
        today,
      )
      .run();
    upserted += 1;
  }

  if (!ctx.dryRun) {
    await upsertDataSource(
      ctx.db,
      "housing-connect-lotteries",
      "NYC Housing Connect Active Lotteries",
      HOUSING_CONNECT_ENDPOINT,
      upserted,
      today,
    );
  }

  return { recordsFetched: rows.length, recordsUpserted: upserted, recordsSkipped: skipped, nextCursor: null };
}

async function runCitibikeStations(ctx: PipelineExecutionContext): Promise<PipelineExecutionResult> {
  const today = ctx.nowIso.slice(0, 10);
  const payload = await fetchJson<{ data?: { stations?: Array<Record<string, unknown>> } }>(
    ctx.fetchImpl,
    CITIBIKE_GBFS_ENDPOINT,
  );
  const stations = payload.data?.stations ?? [];

  let upserted = 0;
  let skipped = 0;
  for (const st of stations) {
    const id = String(st.station_id ?? "").trim();
    const lat = Number(st.lat);
    const lon = Number(st.lon);
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      skipped += 1;
      continue;
    }
    if (ctx.dryRun) continue;
    await ctx.db
      .prepare(
        `INSERT OR REPLACE INTO transit_stops (
           stop_id, mode, name, agency, service_class, capacity, lines_json, lines_search,
           color, latitude, longitude, lat_bucket, lon_bucket, retrieved_on
         ) VALUES (?, 'citibike', ?, 'Citi Bike', NULL, ?, NULL, NULL, '#0055B8', ?, ?, ?, ?, ?)`,
      )
      .bind(
        `citibike:${id}`,
        String(st.name ?? id).trim(),
        toIntOrNull(st.capacity),
        lat,
        lon,
        Math.floor(lat * SPATIAL_BUCKET_SCALE),
        Math.floor(lon * SPATIAL_BUCKET_SCALE),
        today,
      )
      .run();
    upserted += 1;
  }

  if (!ctx.dryRun) {
    await upsertDataSource(
      ctx.db,
      "citibike-gbfs",
      "Citi Bike Live GBFS Stations",
      CITIBIKE_GBFS_ENDPOINT,
      upserted,
      today,
    );
  }

  return { recordsFetched: stations.length, recordsUpserted: upserted, recordsSkipped: skipped, nextCursor: null };
}

async function runHpdBuildingRecord(ctx: PipelineExecutionContext): Promise<PipelineExecutionResult> {
  const today = ctx.nowIso.slice(0, 10);
  const offset = typeof ctx.cursor?.offset === "number" && ctx.cursor.offset >= 0 ? ctx.cursor.offset : 0;
  const url = `${HPD_VIOLATIONS_ENDPOINT}?$select=violationid,buildingid,boroid,block,lot,bbl,class&$where=violationstatus='Open'&$order=:id&$limit=${WORKER_BATCH_LIMIT}&$offset=${offset}`;
  const rows = await fetchJson<Array<Record<string, unknown>>>(ctx.fetchImpl, url);

  const countsByBbl = new Map<string, { total: number; a: number; b: number; c: number }>();
  let skipped = 0;
  for (const row of rows) {
    const bbl = (row.bbl ? String(row.bbl).trim() : null) ?? composeBbl(row.boroid, row.block, row.lot);
    if (!bbl) {
      skipped += 1;
      continue;
    }
    const agg = countsByBbl.get(bbl) ?? { total: 0, a: 0, b: 0, c: 0 };
    agg.total += 1;
    const cls = String(row.class ?? "")
      .trim()
      .toUpperCase();
    if (cls === "A") agg.a += 1;
    else if (cls === "B") agg.b += 1;
    else if (cls === "C") agg.c += 1;
    countsByBbl.set(bbl, agg);
  }

  let upserted = 0;
  if (!ctx.dryRun) {
    for (const [bbl, agg] of countsByBbl.entries()) {
      await ctx.db
        .prepare(
          `INSERT INTO building_record (
             bbl, hpd_registered, open_violations_total, open_violations_a, open_violations_b, open_violations_c, violations_checked_at
           ) VALUES (?, 1, ?, ?, ?, ?, ?)
           ON CONFLICT(bbl) DO UPDATE SET
             open_violations_total = excluded.open_violations_total,
             open_violations_a = excluded.open_violations_a,
             open_violations_b = excluded.open_violations_b,
             open_violations_c = excluded.open_violations_c,
             violations_checked_at = excluded.violations_checked_at`,
        )
        .bind(bbl, agg.total, agg.a, agg.b, agg.c, today)
        .run();
      upserted += 1;
    }
    await upsertDataSource(
      ctx.db,
      "hpd-open-violations",
      "NYC HPD Open Violations (Incremental)",
      HPD_VIOLATIONS_ENDPOINT,
      rows.length,
      today,
    );
  }

  const nextOffset = rows.length < WORKER_BATCH_LIMIT ? 0 : offset + WORKER_BATCH_LIMIT;
  return {
    recordsFetched: rows.length,
    recordsUpserted: upserted,
    recordsSkipped: skipped,
    nextCursor: { offset: nextOffset },
    meta: { offset, nextOffset, distinctBbls: countsByBbl.size },
  };
}

async function runAcrisRecentDeeds(ctx: PipelineExecutionContext): Promise<PipelineExecutionResult> {
  const today = ctx.nowIso.slice(0, 10);
  const sinceDate = typeof ctx.cursor?.sinceDate === "string" ? ctx.cursor.sinceDate : `${today.slice(0, 7)}-01`;
  const masterUrl = `${ACRIS_MASTER_ENDPOINT}?$select=document_id,recorded_datetime&$where=doc_type='DEED' AND recorded_datetime >= '${sinceDate}'&$order=recorded_datetime ASC&$limit=${WORKER_BATCH_LIMIT}`;
  const masters = await fetchJson<Array<Record<string, unknown>>>(ctx.fetchImpl, masterUrl);

  const dateByDoc = new Map<string, string>();
  let latestDate = sinceDate;
  for (const row of masters) {
    const docId = String(row.document_id ?? "").trim();
    const recDate = String(row.recorded_datetime ?? "").slice(0, 10);
    if (docId && recDate) {
      dateByDoc.set(docId, recDate);
      if (recDate > latestDate) latestDate = recDate;
    }
  }

  let upserted = 0;
  let skipped = 0;
  if (dateByDoc.size > 0) {
    const docIds = [...dateByDoc.keys()].slice(0, 50);
    const inClause = docIds.map((id) => `'${id.replaceAll("'", "")}'`).join(",");
    const legalsUrl = `${ACRIS_LEGALS_ENDPOINT}?$select=document_id,borough,block,lot&$where=document_id in(${inClause})&$limit=${WORKER_BATCH_LIMIT}`;
    const legals = await fetchJson<Array<Record<string, unknown>>>(ctx.fetchImpl, legalsUrl);
    for (const legal of legals) {
      const bbl = composeBbl(legal.borough, legal.block, legal.lot);
      const docId = String(legal.document_id ?? "").trim();
      const deedDate = dateByDoc.get(docId);
      if (!bbl || !deedDate) {
        skipped += 1;
        continue;
      }
      if (ctx.dryRun) continue;
      await ctx.db
        .prepare(
          `INSERT INTO building_attributes_and_freshness (
             bbl, last_deed_date, deed_document_id, new_deed_flag, hpd_stale_flag, source_url, retrieved_on
           ) VALUES (?, ?, ?, 1, 0, ?, ?)
           ON CONFLICT(bbl) DO UPDATE SET
             last_deed_date = excluded.last_deed_date,
             deed_document_id = excluded.deed_document_id,
             new_deed_flag = 1,
             retrieved_on = excluded.retrieved_on`,
        )
        .bind(bbl, deedDate, docId, ACRIS_MASTER_ENDPOINT, today)
        .run();
      upserted += 1;
    }
  }

  if (!ctx.dryRun) {
    await upsertDataSource(
      ctx.db,
      "acris-recent-deeds",
      "NYC ACRIS Recent Deeds (Incremental)",
      ACRIS_MASTER_ENDPOINT,
      upserted,
      today,
    );
  }

  return {
    recordsFetched: masters.length,
    recordsUpserted: upserted,
    recordsSkipped: skipped,
    nextCursor: { sinceDate: latestDate },
    meta: { sinceDate, latestDate },
  };
}

export const PIPELINE_HANDLERS: Record<string, PipelineHandler> = {
  "nychdc-rerentals": runNychdcRerentals,
  "housing-connect-lotteries": runHousingConnectLotteries,
  "citibike-stations": runCitibikeStations,
  "hpd-building-record": runHpdBuildingRecord,
  "acris-recent-deeds": runAcrisRecentDeeds,
};
