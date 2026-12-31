import { SPATIAL_BUCKET_SCALE } from "../api/query-helpers";

interface PipelineExecutionContext {
  db: D1Database;
  fetchImpl: typeof fetch;
  cursor: Record<string, unknown> | null;
  dryRun: boolean;
  nowIso: string;
}

interface PipelineExecutionResult {
  recordsFetched: number;
  recordsUpserted: number;
  recordsSkipped: number;
  nextCursor: Record<string, unknown> | null;
  summary: string;
  sourceTable: string;
  sourceTitle: string;
  sourceUrl: string;
}

type PipelineHandler = (ctx: PipelineExecutionContext) => Promise<PipelineExecutionResult>;

const NYCHDC_RERENTALS_URL = "https://www.nychdc.com/find-re-rentals";
const HOUSING_CONNECT_URL = "https://data.cityofnewyork.us/resource/vy5i-a666.json?$limit=250";
const CITIBIKE_GBFS_URL = "https://gbfs.citibikenyc.com/gbfs/en/station_information.json";
const HPD_VIOLATIONS_BASE = "https://data.cityofnewyork.us/resource/wvxf-dwi5.json";
const HPD_HEAT_BASE = "https://data.cityofnewyork.us/resource/ygpa-z7cr.json";
const HPD_BEDBUGS_BASE = "https://data.cityofnewyork.us/resource/wz6d-d3jb.json";
const ACRIS_MASTER_BASE = "https://data.cityofnewyork.us/resource/bnx9-e6tj.json";
const ACRIS_LEGALS_BASE = "https://data.cityofnewyork.us/resource/8h5j-fqxa.json";

const WORKER_BATCH_LIMIT = 250;
const D1_STATEMENT_CHUNK_SIZE = 50;
const HPD_BBL_BATCH_SIZE = 40;
// Keeps Socrata $where IN(...) query length safely below URL limits and matches master fetch size.
const MAX_ACRIS_DEEDS_PER_RUN = 50;
const FETCH_TIMEOUT_MS = 15_000;

const BOROUGH_BY_CODE: Record<string, string> = {
  "1": "Manhattan",
  "2": "Bronx",
  "3": "Brooklyn",
  "4": "Queens",
  "5": "Staten Island",
};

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

function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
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

function makeBbl(boroughCode: unknown, block: unknown, lot: unknown): string | null {
  const boro = String(boroughCode ?? "").trim();
  const blockNum = Number(block);
  const lotNum = Number(lot);
  if (!["1", "2", "3", "4", "5"].includes(boro)) return null;
  if (!Number.isInteger(blockNum) || blockNum <= 0 || !Number.isInteger(lotNum) || lotNum <= 0) return null;
  return `${boro}${String(blockNum).padStart(5, "0")}${String(lotNum).padStart(4, "0")}`;
}

function buildSocrataUrl(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

function isSafeSoqlTimestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?)?$/.test(value);
}

function isSafeDocId(value: string): boolean {
  return /^[A-Za-z0-9_-]{4,32}$/.test(value);
}

async function runStatementChunks(db: D1Database, statements: D1PreparedStatement[]): Promise<void> {
  for (let i = 0; i < statements.length; i += D1_STATEMENT_CHUNK_SIZE) {
    const chunk = statements.slice(i, i + D1_STATEMENT_CHUNK_SIZE);
    await db.batch(chunk);
  }
}

function parseNychdcRerentalsHtml(html: string): Array<Record<string, unknown>> {
  const match = html.match(/<script[^>]*data-drupal-selector="drupal-settings-json"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match?.[1]) return [];
  const parsed = JSON.parse(match[1]) as { properties?: unknown };
  if (!Array.isArray(parsed.properties)) return [];
  return parsed.properties.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
}

async function fetchJson<T>(fetchImpl: typeof fetch, url: string): Promise<T> {
  const response = await fetchImpl(url, {
    headers: { accept: "application/json", "user-agent": "nyc-rentals-ingest/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  return (await response.json()) as T;
}

const runNychdcRerentals: PipelineHandler = async (ctx) => {
  const response = await ctx.fetchImpl(NYCHDC_RERENTALS_URL, {
    headers: { accept: "text/html", "user-agent": "nyc-rentals-ingest/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${NYCHDC_RERENTALS_URL}`);
  }
  const html = await response.text();
  const properties = parseNychdcRerentalsHtml(html);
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
          ctaUrl ?? pdfUrl ?? NYCHDC_RERENTALS_URL,
          pdfUrl,
          NYCHDC_RERENTALS_URL,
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
    nextCursor: { lastCount: seenNids.size },
    summary: `Parsed ${properties.length} NYCHDC re-rental properties (${seenNids.size} unique).`,
    sourceTable: "affordable_pathways",
    sourceTitle: "NYCHDC Find Re-Rentals",
    sourceUrl: NYCHDC_RERENTALS_URL,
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

    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO affordable_pathways (
             pathway_id, bbl, pathway_kind, project_name, address_raw, borough, zip,
             eli_units, vli_units, li_units, mi_units, mid_units, total_affordable_units,
             lottery_url, lottery_end_date, open_now, waiting_list, source_url, retrieved_on
           ) VALUES (?, ?, 'open-lottery', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
           ON CONFLICT(pathway_id) DO UPDATE SET
             project_name = excluded.project_name,
             address_raw = excluded.address_raw,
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
          toNonEmptyString(row.bbl),
          projectName,
          toNonEmptyString(row.address),
          borough,
          zip,
          toFiniteNumber(row.extremely_low_income_units) ?? 0,
          toFiniteNumber(row.very_low_income_units) ?? 0,
          toFiniteNumber(row.low_income_units) ?? 0,
          toFiniteNumber(row.moderate_income_units) ?? 0,
          toFiniteNumber(row.middle_income_units) ?? 0,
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

interface HpdBuildingCounts {
  total: number;
  a: number;
  b: number;
  c: number;
  heat12m: number;
  bedbugsLatest: number | null;
  bedbugYear: number | null;
}

const runHpdBuildingRecord: PipelineHandler = async (ctx) => {
  const lastBbl = typeof ctx.cursor?.lastBbl === "string" ? ctx.cursor.lastBbl : "";
  const bblQuery = await ctx.db
    .prepare("SELECT bbl FROM buildings WHERE bbl > ? ORDER BY bbl ASC LIMIT ?")
    .bind(lastBbl, HPD_BBL_BATCH_SIZE)
    .all<{ bbl: string }>();

  let bbls = (bblQuery.results ?? []).map((row) => row.bbl).filter((b) => /^\d{10}$/.test(b));
  let wrapped = false;
  if (bbls.length === 0 && lastBbl !== "") {
    const restartQuery = await ctx.db
      .prepare("SELECT bbl FROM buildings ORDER BY bbl ASC LIMIT ?")
      .bind(HPD_BBL_BATCH_SIZE)
      .all<{ bbl: string }>();
    bbls = (restartQuery.results ?? []).map((row) => row.bbl).filter((b) => /^\d{10}$/.test(b));
    wrapped = true;
  }

  if (bbls.length === 0) {
    return {
      recordsFetched: 0,
      recordsUpserted: 0,
      recordsSkipped: 0,
      nextCursor: { lastBbl: "" },
      summary: "No buildings available in D1 for HPD building record sync.",
      sourceTable: "building_record",
      sourceTitle: "NYC HPD Violations, Heat & Bedbugs (Socrata)",
      sourceUrl: HPD_VIOLATIONS_BASE,
    };
  }

  const inClause = bbls.map((b) => `'${b}'`).join(",");
  const oneYearAgo = new Date(Date.parse(ctx.nowIso) - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const violationsUrl = buildSocrataUrl(HPD_VIOLATIONS_BASE, {
    $select: "bbl,class,count(*) as cnt",
    $where: `violationstatus='Open' AND bbl in(${inClause})`,
    $group: "bbl,class",
    $limit: "500",
  });
  const heatUrl = buildSocrataUrl(HPD_HEAT_BASE, {
    $select: "bbl,count(*) as cnt",
    $where: `receiveddate >= '${oneYearAgo}' AND bbl in(${inClause})`,
    $group: "bbl",
    $limit: "200",
  });
  const bedbugsUrl = buildSocrataUrl(HPD_BEDBUGS_BASE, {
    $select: "bbl,infested_dwelling_unit_count,filing_date",
    $where: `bbl in(${inClause})`,
    $order: "filing_date DESC",
    $limit: "200",
  });

  const [violations, heatRows, bedbugRows] = await Promise.all([
    fetchJson<Array<{ bbl?: string; class?: string; cnt?: string }>>(ctx.fetchImpl, violationsUrl),
    fetchJson<Array<{ bbl?: string; cnt?: string }>>(ctx.fetchImpl, heatUrl),
    fetchJson<Array<{ bbl?: string; infested_dwelling_unit_count?: string; filing_date?: string }>>(
      ctx.fetchImpl,
      bedbugsUrl,
    ),
  ]);

  const byBbl = new Map<string, HpdBuildingCounts>();
  for (const bbl of bbls) {
    byBbl.set(bbl, { total: 0, a: 0, b: 0, c: 0, heat12m: 0, bedbugsLatest: null, bedbugYear: null });
  }

  for (const row of violations) {
    const entry = row.bbl ? byBbl.get(row.bbl) : undefined;
    const count = toFiniteNumber(row.cnt) ?? 0;
    if (!entry || count <= 0) continue;
    const cls = String(row.class ?? "").toUpperCase();
    entry.total += count;
    if (cls === "A") entry.a += count;
    else if (cls === "B") entry.b += count;
    else if (cls === "C") entry.c += count;
  }

  for (const row of heatRows) {
    const entry = row.bbl ? byBbl.get(row.bbl) : undefined;
    const count = toFiniteNumber(row.cnt) ?? 0;
    if (entry && count > 0) entry.heat12m = count;
  }

  for (const row of bedbugRows) {
    const entry = row.bbl ? byBbl.get(row.bbl) : undefined;
    if (!entry || entry.bedbugsLatest !== null) continue;
    const infested = toFiniteNumber(row.infested_dwelling_unit_count);
    if (infested !== null) {
      entry.bedbugsLatest = infested;
      const year = row.filing_date ? Number(String(row.filing_date).slice(0, 4)) : Number.NaN;
      entry.bedbugYear = Number.isInteger(year) && year >= 2000 ? year : null;
    }
  }

  const retrievedOn = ctx.nowIso.slice(0, 10);
  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;

  for (const [bbl, counts] of byBbl.entries()) {
    recordsUpserted += 1;
    if (ctx.dryRun) continue;
    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO building_record (
             bbl, hpd_registered, open_violations_total, open_violations_a, open_violations_b, open_violations_c,
             heat_complaints_12m, bedbug_infested_units, bedbug_filing_year,
             violations_checked_at, complaints_checked_at, bedbug_checked_at
           ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(bbl) DO UPDATE SET
             open_violations_total = excluded.open_violations_total,
             open_violations_a = excluded.open_violations_a,
             open_violations_b = excluded.open_violations_b,
             open_violations_c = excluded.open_violations_c,
             heat_complaints_12m = excluded.heat_complaints_12m,
             bedbug_infested_units = COALESCE(excluded.bedbug_infested_units, building_record.bedbug_infested_units),
             bedbug_filing_year = COALESCE(excluded.bedbug_filing_year, building_record.bedbug_filing_year),
             violations_checked_at = excluded.violations_checked_at,
             complaints_checked_at = excluded.complaints_checked_at,
             bedbug_checked_at = excluded.bedbug_checked_at`,
        )
        .bind(
          bbl,
          counts.total,
          counts.a,
          counts.b,
          counts.c,
          counts.heat12m,
          counts.bedbugsLatest,
          counts.bedbugYear,
          retrievedOn,
          retrievedOn,
          retrievedOn,
        ),
    );
  }

  if (!ctx.dryRun && statements.length > 0) {
    await runStatementChunks(ctx.db, statements);
  }

  const nextLastBbl = bbls.length < HPD_BBL_BATCH_SIZE && !wrapped ? "" : (bbls[bbls.length - 1] ?? "");
  const totalFetched = violations.length + heatRows.length + bedbugRows.length;

  return {
    recordsFetched: totalFetched,
    recordsUpserted,
    recordsSkipped: 0,
    nextCursor: { lastBbl: nextLastBbl },
    summary: `Synced HPD violations, heat, and bedbugs for ${recordsUpserted} BBLs (cursor=${nextLastBbl || "wrapped"}).`,
    sourceTable: "building_record",
    sourceTitle: "NYC HPD Violations, Heat & Bedbugs (Socrata)",
    sourceUrl: HPD_VIOLATIONS_BASE,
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
};
