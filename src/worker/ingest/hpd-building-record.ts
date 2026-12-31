/**
 * Refreshes `building_record` for the next few buildings: open HPD violations, heat complaints and bedbug reports.
 * It must write the same values as `scripts/ingest/ingest_building_record.mjs`, which filled the table.
 */
import {
  BOROUGH_BY_CODE,
  buildSocrataUrl,
  fetchJson,
  makeBbl,
  type PipelineExecutionResult,
  type PipelineHandler,
  runStatementChunks,
  type StandaloneFetch,
  toFiniteNumber,
} from "./pipeline-helpers";

const VIOLATIONS_URL = "https://data.cityofnewyork.us/resource/wvxf-dwi5.json";
const COMPLAINTS_URL = "https://data.cityofnewyork.us/resource/ygpa-z7cr.json";
const BEDBUGS_URL = "https://data.cityofnewyork.us/resource/wz6d-d3jb.json";

/** Each building adds its ID, BBL and lot to the request URL. 40 buildings give about 4,400 characters, which the city accepts. */
const BUILDINGS_PER_RUN = 40;
/** On 2026-12-31 the largest batch of 40 buildings had 1,892 rows, so a full page means that something is wrong. */
const CITY_ROW_LIMIT = 5_000;

const BOROUGH_CODE_BY_CITY_NAME = new Map(
  Object.entries(BOROUGH_BY_CODE).map(([code, name]) => [name.toUpperCase(), code]),
);

interface BatchBuilding {
  bbl: string;
  hpdBuildingId: string | null;
  /** On the HPD register. As in the importer, either HPD ID is enough. */
  isRegistered: boolean;
}

/** The ways in which a city row can name its building. Socrata leaves out a column that is empty. */
interface BuildingReference {
  hpdBuildingId?: string;
  bbl?: string;
  /** Built from the row's borough, block and lot. */
  lotBbl?: string | null;
}

interface ViolationRow {
  buildingid?: string;
  bbl?: string;
  boroid?: string;
  block?: string;
  lot?: string;
  class?: string;
  violation_count?: string;
}

interface ComplaintRow {
  building_id?: string;
  borough?: string;
  block?: string;
  lot?: string;
  complaint_count?: string;
}

interface BedbugRow {
  building_id?: string;
  bbl?: string;
  infested_dwelling_unit_count?: string;
  filing_date?: string;
  filing_period_start_date?: string;
  filling_period_end_date?: string;
}

interface CityRows {
  violations: ViolationRow[];
  complaints: ComplaintRow[];
  bedbugs: BedbugRow[];
}

interface ViolationCounts {
  total: number;
  a: number;
  b: number;
  c: number;
}

interface BedbugReport {
  infestedUnits: number | null;
  filingYear: number | null;
  filingDate: string;
}

interface BuildingRecord {
  bbl: string;
  isRegistered: boolean;
  violations: ViolationCounts | null;
  heatComplaints: number | null;
  bedbugReport: BedbugReport | null;
}

type FindBbl = (reference: BuildingReference) => string | null;

async function selectBuildingsAfter(db: D1Database, lastBbl: string): Promise<BatchBuilding[]> {
  const { results } = await db
    .prepare(
      `SELECT bbl, hpd_building_id, (hpd_building_id IS NOT NULL OR hpd_registration_id IS NOT NULL) AS is_registered
       FROM buildings WHERE bbl > ? ORDER BY bbl ASC LIMIT ?`,
    )
    .bind(lastBbl, BUILDINGS_PER_RUN)
    .all<{ bbl: string; hpd_building_id: string | null; is_registered: number }>();
  return results
    .filter((row) => /^\d{10}$/.test(row.bbl))
    .map((row) => ({ bbl: row.bbl, hpdBuildingId: row.hpd_building_id, isRegistered: row.is_registered === 1 }));
}

function inListClause(column: string, values: string[]): string {
  return `${column} in(${values.map((value) => `'${value}'`).join(",")})`;
}

/** Matches rows on any of these lots. `toCityBorough` turns a borough code into the dataset's own value. */
function lotClause(bbls: string[], boroughColumn: string, toCityBorough: (code: string) => string): string {
  return anyOfClause(
    bbls.map((bbl) => {
      const borough = toCityBorough(bbl.slice(0, 1));
      const block = Number(bbl.slice(1, 6));
      const lot = Number(bbl.slice(6));
      return `(${boroughColumn}='${borough}' AND block='${block}' AND lot='${lot}')`;
    }),
  );
}

function anyOfClause(clauses: string[]): string {
  return `(${clauses.join(" OR ")})`;
}

/** The date as YYYY-MM-DD, which is how Canadian English writes it. The importer uses New York's date too. */
function dateInNewYork(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** The same day one year before. 29 February becomes 28 February. */
function oneYearBefore(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4)) - 1;
  const monthAndDay = isoDate.slice(5);
  return `${year}-${monthAndDay === "02-29" ? "02-28" : monthAndDay}`;
}

/** Fails when the answer fills the limit, because rows may be missing and the counts would be too low. */
async function fetchAllRows<Row>(
  fetchImpl: StandaloneFetch,
  datasetUrl: string,
  query: Record<string, string>,
): Promise<Row[]> {
  const rows = await fetchJson<Row[]>(
    fetchImpl,
    buildSocrataUrl(datasetUrl, { ...query, $limit: String(CITY_ROW_LIMIT) }),
  );
  if (rows.length >= CITY_ROW_LIMIT) {
    throw new Error(`${datasetUrl} returned ${rows.length} rows, the most one request may return`);
  }
  return rows;
}

async function fetchCityRows(
  fetchImpl: StandaloneFetch,
  registered: BatchBuilding[],
  checkedOn: string,
): Promise<CityRows> {
  const bbls = registered.map((building) => building.bbl);
  const hpdBuildingIds = registered.flatMap((building) => building.hpdBuildingId ?? []);
  const bblClause = inListClause("bbl", bbls);
  // The city rejects an empty list.
  const idClauses = (column: string) => (hpdBuildingIds.length > 0 ? [inListClause(column, hpdBuildingIds)] : []);
  const cityBoroughName = (code: string) => (BOROUGH_BY_CODE[code] ?? "").toUpperCase();

  const violationInBatch = anyOfClause([
    ...idClauses("buildingid"),
    bblClause,
    lotClause(bbls, "boroid", (code) => code),
  ]);
  // The importer does not read the BBL of a complaint, so neither does this.
  const complaintInBatch = anyOfClause([...idClauses("building_id"), lotClause(bbls, "borough", cityBoroughName)]);
  // The bedbug dataset has no block or lot.
  const bedbugReportInBatch = anyOfClause([...idClauses("building_id"), bblClause]);
  const oneYearOfComplaints = `received_date >= '${oneYearBefore(checkedOn)}' AND received_date <= '${checkedOn}T23:59:59'`;

  const [violations, complaints, bedbugs] = await Promise.all([
    fetchAllRows<ViolationRow>(fetchImpl, VIOLATIONS_URL, {
      $select: "buildingid,bbl,boroid,block,lot,class,count(*) as violation_count",
      $where: `violationstatus='Open' AND ${violationInBatch}`,
      $group: "buildingid,bbl,boroid,block,lot,class",
    }),
    fetchAllRows<ComplaintRow>(fetchImpl, COMPLAINTS_URL, {
      // The dataset has one row per problem, so a complaint about three rooms takes three rows.
      $select: "building_id,borough,block,lot,count(distinct complaint_id) as complaint_count",
      $where: `major_category='HEAT/HOT WATER' AND ${oneYearOfComplaints} AND ${complaintInBatch}`,
      $group: "building_id,borough,block,lot",
    }),
    fetchAllRows<BedbugRow>(fetchImpl, BEDBUGS_URL, {
      // "filling_period_end_date" is the city's own spelling. "filing_..." fails with HTTP 400.
      $select:
        "building_id,bbl,infested_dwelling_unit_count,filing_date,filing_period_start_date,filling_period_end_date",
      $where: bedbugReportInBatch,
      // The first of two equally recent reports wins, so the order must not vary.
      $order: ":id",
    }),
  ]);
  return { violations, complaints, bedbugs };
}

/**
 * Returns the function that finds a row's building: by HPD building ID first, then BBL, then lot.
 * It knows every building that the rows name, so a row that belongs to a building outside the batch is not
 * counted for one inside it.
 */
async function loadBblFinder(db: D1Database, references: BuildingReference[]): Promise<FindBbl> {
  const hpdBuildingIds = new Set<string>();
  const bbls = new Set<string>();
  for (const { hpdBuildingId, bbl, lotBbl } of references) {
    if (hpdBuildingId) hpdBuildingIds.add(hpdBuildingId);
    if (bbl) bbls.add(bbl);
    if (lotBbl) bbls.add(lotBbl);
  }
  const { results } = await db
    // One JSON parameter each, because D1 allows at most 100 parameters.
    .prepare(
      `SELECT bbl, hpd_building_id FROM buildings
       WHERE bbl IN (SELECT value FROM json_each(?)) OR hpd_building_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify([...bbls]), JSON.stringify([...hpdBuildingIds]))
    .all<{ bbl: string; hpd_building_id: string | null }>();

  const knownBbls = new Set(results.map((row) => row.bbl));
  const bblByHpdBuildingId = new Map(results.map((row) => [row.hpd_building_id, row.bbl]));

  return ({ hpdBuildingId, bbl, lotBbl }) => {
    const bblOfId = hpdBuildingId ? bblByHpdBuildingId.get(hpdBuildingId) : undefined;
    if (bblOfId) return bblOfId;
    if (bbl && knownBbls.has(bbl)) return bbl;
    if (lotBbl && knownBbls.has(lotBbl)) return lotBbl;
    return null;
  };
}

const violationReference = (row: ViolationRow): BuildingReference => ({
  hpdBuildingId: row.buildingid,
  bbl: row.bbl,
  lotBbl: makeBbl(row.boroid, row.block, row.lot),
});

const complaintReference = (row: ComplaintRow): BuildingReference => ({
  hpdBuildingId: row.building_id,
  lotBbl: makeBbl(BOROUGH_CODE_BY_CITY_NAME.get(row.borough ?? ""), row.block, row.lot),
});

const bedbugReference = (row: BedbugRow): BuildingReference => ({ hpdBuildingId: row.building_id, bbl: row.bbl });

function countViolations(rows: ViolationRow[], findBbl: FindBbl): Map<string, ViolationCounts> {
  const countsByBbl = new Map<string, ViolationCounts>();
  for (const row of rows) {
    const bbl = findBbl(violationReference(row));
    if (!bbl) continue;
    const counts = countsByBbl.get(bbl) ?? { total: 0, a: 0, b: 0, c: 0 };
    const violationCount = toFiniteNumber(row.violation_count) ?? 0;
    // The total also holds class I orders.
    counts.total += violationCount;
    if (row.class === "A") counts.a += violationCount;
    else if (row.class === "B") counts.b += violationCount;
    else if (row.class === "C") counts.c += violationCount;
    countsByBbl.set(bbl, counts);
  }
  return countsByBbl;
}

function countHeatComplaints(rows: ComplaintRow[], findBbl: FindBbl): Map<string, number> {
  const countByBbl = new Map<string, number>();
  for (const row of rows) {
    const bbl = findBbl(complaintReference(row));
    if (!bbl) continue;
    countByBbl.set(bbl, (countByBbl.get(bbl) ?? 0) + (toFiniteNumber(row.complaint_count) ?? 0));
  }
  return countByBbl;
}

function parseBedbugReport(row: BedbugRow): BedbugReport {
  // A report filed in January covers a period that ended the year before, so the period's end comes first.
  const yearSource = row.filling_period_end_date ?? row.filing_date ?? row.filing_period_start_date;
  return {
    infestedUnits: toFiniteNumber(row.infested_dwelling_unit_count),
    filingYear: yearSource ? Number(yearSource.slice(0, 4)) : null,
    filingDate: row.filing_date ?? row.filling_period_end_date ?? "",
  };
}

function isNewerReport(report: BedbugReport, other: BedbugReport): boolean {
  const year = report.filingYear ?? 0;
  const otherYear = other.filingYear ?? 0;
  return year > otherYear || (year === otherYear && report.filingDate > other.filingDate);
}

function findLatestBedbugReports(rows: BedbugRow[], findBbl: FindBbl): Map<string, BedbugReport> {
  const latestByBbl = new Map<string, BedbugReport>();
  for (const row of rows) {
    const bbl = findBbl(bedbugReference(row));
    if (!bbl) continue;
    const report = parseBedbugReport(row);
    const latest = latestByBbl.get(bbl);
    if (!latest || isNewerReport(report, latest)) latestByBbl.set(bbl, report);
  }
  return latestByBbl;
}

const UPSERT_RECORD_SQL = `
  INSERT INTO building_record (
    bbl, hpd_registered, open_violations_total, open_violations_a, open_violations_b, open_violations_c,
    heat_complaints_12m, bedbug_infested_units, bedbug_filing_year,
    violations_checked_at, complaints_checked_at, bedbug_checked_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(bbl) DO UPDATE SET
    hpd_registered = excluded.hpd_registered,
    open_violations_total = excluded.open_violations_total,
    open_violations_a = excluded.open_violations_a,
    open_violations_b = excluded.open_violations_b,
    open_violations_c = excluded.open_violations_c,
    heat_complaints_12m = excluded.heat_complaints_12m,
    bedbug_infested_units = excluded.bedbug_infested_units,
    bedbug_filing_year = excluded.bedbug_filing_year,
    violations_checked_at = excluded.violations_checked_at,
    complaints_checked_at = excluded.complaints_checked_at,
    bedbug_checked_at = excluded.bedbug_checked_at`;

function buildUpsertStatement(db: D1Database, record: BuildingRecord, checkedOn: string): D1PreparedStatement {
  return db
    .prepare(UPSERT_RECORD_SQL)
    .bind(
      record.bbl,
      record.isRegistered ? 1 : 0,
      record.violations?.total ?? null,
      record.violations?.a ?? null,
      record.violations?.b ?? null,
      record.violations?.c ?? null,
      record.heatComplaints,
      record.bedbugReport?.infestedUnits ?? null,
      record.bedbugReport?.filingYear ?? null,
      checkedOn,
      checkedOn,
      checkedOn,
    );
}

/** A building outside the HPD register gets no counts, so the page says "no record" and never "none". */
function toUnregisteredRecord({ bbl }: BatchBuilding): BuildingRecord {
  return { bbl, isRegistered: false, violations: null, heatComplaints: null, bedbugReport: null };
}

function toRegisteredRecords(registered: BatchBuilding[], cityRows: CityRows, findBbl: FindBbl): BuildingRecord[] {
  const violationsByBbl = countViolations(cityRows.violations, findBbl);
  const heatComplaintsByBbl = countHeatComplaints(cityRows.complaints, findBbl);
  const bedbugReportByBbl = findLatestBedbugReports(cityRows.bedbugs, findBbl);

  return registered.map(({ bbl }) => ({
    bbl,
    isRegistered: true,
    violations: violationsByBbl.get(bbl) ?? { total: 0, a: 0, b: 0, c: 0 },
    heatComplaints: heatComplaintsByBbl.get(bbl) ?? 0,
    bedbugReport: bedbugReportByBbl.get(bbl) ?? null,
  }));
}

function buildResult(
  counts: Pick<PipelineExecutionResult, "recordsFetched" | "recordsUpserted">,
  lastBbl: string,
  summary: string,
): PipelineExecutionResult {
  return {
    ...counts,
    recordsSkipped: 0,
    nextCursor: { lastBbl },
    summary,
    sourceTable: "building_record",
    sourceTitle: "NYC HPD Violations, Heat & Bedbugs (Socrata)",
    sourceUrl: VIOLATIONS_URL,
  };
}

export const runHpdBuildingRecord: PipelineHandler = async (ctx) => {
  const lastBbl = typeof ctx.cursor?.lastBbl === "string" ? ctx.cursor.lastBbl : "";
  let batch = await selectBuildingsAfter(ctx.db, lastBbl);
  if (batch.length === 0 && lastBbl !== "") {
    // The last run reached the end of the table, so start again.
    batch = await selectBuildingsAfter(ctx.db, "");
  }
  const lastBuilding = batch.at(-1);
  if (!lastBuilding) {
    return buildResult(
      { recordsFetched: 0, recordsUpserted: 0 },
      "",
      "No buildings available in D1 for HPD building record sync.",
    );
  }

  const checkedOn = dateInNewYork(ctx.nowIso);
  const registered = batch.filter((building) => building.isRegistered);
  const unregistered = batch.filter((building) => !building.isRegistered);

  const cityRows: CityRows =
    registered.length > 0
      ? await fetchCityRows(ctx.fetchImpl, registered, checkedOn)
      : { violations: [], complaints: [], bedbugs: [] };

  if (!ctx.dryRun) {
    const findBbl = await loadBblFinder(ctx.db, [
      ...cityRows.violations.map(violationReference),
      ...cityRows.complaints.map(complaintReference),
      ...cityRows.bedbugs.map(bedbugReference),
    ]);
    const records = [...toRegisteredRecords(registered, cityRows, findBbl), ...unregistered.map(toUnregisteredRecord)];
    await runStatementChunks(
      ctx.db,
      records.map((record) => buildUpsertStatement(ctx.db, record, checkedOn)),
    );
  }

  return buildResult(
    {
      recordsFetched: cityRows.violations.length + cityRows.complaints.length + cityRows.bedbugs.length,
      recordsUpserted: batch.length,
    },
    lastBuilding.bbl,
    `Synced HPD violations, heat, and bedbugs for ${batch.length} buildings, ${registered.length} of them on the HPD register (last BBL ${lastBuilding.bbl}).`,
  );
};
