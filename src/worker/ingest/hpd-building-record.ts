/**
 * Refreshes `building_record` for every building: open HPD violations, heat complaints and bedbug reports.
 * The violation rates of the managing agents follow from these counts, so the run refreshes them too.
 * It must write the same values as `scripts/ingest/ingest_building_record.mjs`, which filled the table.
 *
 * A run reads the whole city with one request per dataset, and handles the rows while they arrive.
 */
import { refreshManagerViolationRates } from "./manager-violation-rates";
import {
  BOROUGH_BY_CODE,
  buildSocrataUrl,
  dateInNewYork,
  fetchCsvRows,
  makeBbl,
  type PipelineHandler,
  type StandaloneFetch,
  toFiniteNumber,
} from "./pipeline-helpers";

/** Shown to people as the source, so it is the address that a browser opens instead of downloading. */
const SOURCE_URL = "https://data.cityofnewyork.us/resource/wvxf-dwi5.json";
const VIOLATIONS_URL = "https://data.cityofnewyork.us/resource/wvxf-dwi5.csv";
const COMPLAINTS_URL = "https://data.cityofnewyork.us/resource/ygpa-z7cr.csv";
const BEDBUGS_URL = "https://data.cityofnewyork.us/resource/wz6d-d3jb.csv";

/** Far above the largest answer, 760,815 bedbug reports on 2026-12-31. Without a limit the city sends 1,000 rows. */
const CITY_ROW_LIMIT = 5_000_000;
/** The largest answer took 16 seconds on 2026-12-31, and a slow day at the city can take several times that. */
const CITY_TIMEOUT_MS = 180_000;
/** Keeps each D1 answer far below its limit of 50 MB. */
const BUILDINGS_PER_READ = 50_000;
/** Travels as one JSON parameter of about 1 MB. D1 allows 2 MB. */
const RECORDS_PER_WRITE = 4_000;

const BOROUGH_CODE_BY_CITY_NAME = new Map(
  Object.entries(BOROUGH_BY_CODE).map(([code, name]) => [name.toUpperCase(), code]),
);

interface Building {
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
  filling_period_end_date?: string;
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

/** What the city's three datasets say, by BBL. A building has no entry when no row names it. */
interface CityFindings {
  violations: Map<string, ViolationCounts>;
  heatComplaints: Map<string, number>;
  bedbugReports: Map<string, BedbugReport>;
  /** Rows of all three datasets, for the run report. */
  rowsFetched: number;
}

/** Written as JSON: `UPSERT_CHANGED_VALUES_SQL` reads these field names, and SQLite turns `true` into 1. */
interface BuildingRecord {
  bbl: string;
  isRegistered: boolean;
  violations: ViolationCounts | null;
  heatComplaints: number | null;
  bedbugReport: BedbugReport | null;
}

type FindBbl = (reference: BuildingReference) => string | null;

async function loadBuildings(db: D1Database): Promise<Building[]> {
  const buildings: Building[] = [];
  let lastBbl = "";
  while (true) {
    const { results } = await db
      .prepare(
        `SELECT bbl, hpd_building_id, (hpd_building_id IS NOT NULL OR hpd_registration_id IS NOT NULL) AS is_registered
         FROM buildings WHERE bbl > ? ORDER BY bbl LIMIT ?`,
      )
      .bind(lastBbl, BUILDINGS_PER_READ)
      .all<{ bbl: string; hpd_building_id: string | null; is_registered: number }>();
    for (const row of results) {
      buildings.push({ bbl: row.bbl, hpdBuildingId: row.hpd_building_id, isRegistered: row.is_registered === 1 });
    }
    const lastRow = results.at(-1);
    if (!lastRow || results.length < BUILDINGS_PER_READ) return buildings;
    lastBbl = lastRow.bbl;
  }
}

/** The same day one year before. 29 February becomes 28 February. */
function oneYearBefore(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4)) - 1;
  const monthAndDay = isoDate.slice(5);
  return `${year}-${monthAndDay === "02-29" ? "02-28" : monthAndDay}`;
}

/**
 * Fails when the answer fills the limit, because rows may be missing and the counts would be too low. It also fails
 * when there are no rows. No dataset is ever empty citywide, and the run would set every building's counts to 0.
 */
async function* fetchCityRows<Row>(
  fetchImpl: StandaloneFetch,
  datasetUrl: string,
  query: Record<string, string>,
): AsyncGenerator<Row[]> {
  const url = buildSocrataUrl(datasetUrl, { ...query, $limit: String(CITY_ROW_LIMIT) });
  let rowCount = 0;
  for await (const rows of fetchCsvRows<Row>(fetchImpl, url, CITY_TIMEOUT_MS)) {
    rowCount += rows.length;
    yield rows;
  }
  if (rowCount === 0) throw new Error(`${datasetUrl} returned no rows`);
  if (rowCount >= CITY_ROW_LIMIT) {
    throw new Error(`${datasetUrl} returned ${rowCount} rows, the most one request may return`);
  }
}

/** Returns the function that finds a row's building: by HPD building ID first, then BBL, then lot. */
function createBblFinder(buildings: Building[]): FindBbl {
  const knownBbls = new Set<string>();
  const bblByHpdBuildingId = new Map<string, string>();
  for (const { bbl, hpdBuildingId } of buildings) {
    knownBbls.add(bbl);
    if (hpdBuildingId) bblByHpdBuildingId.set(hpdBuildingId, bbl);
  }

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

function addViolations(countsByBbl: Map<string, ViolationCounts>, rows: ViolationRow[], findBbl: FindBbl): void {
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
}

function addHeatComplaints(countByBbl: Map<string, number>, rows: ComplaintRow[], findBbl: FindBbl): void {
  for (const row of rows) {
    const bbl = findBbl(complaintReference(row));
    if (!bbl) continue;
    countByBbl.set(bbl, (countByBbl.get(bbl) ?? 0) + (toFiniteNumber(row.complaint_count) ?? 0));
  }
}

function parseBedbugReport(row: BedbugRow): BedbugReport {
  // A report filed in January covers a period that ended the year before, so the period's end comes first.
  const yearSource = row.filling_period_end_date ?? row.filing_date;
  return {
    infestedUnits: toFiniteNumber(row.infested_dwelling_unit_count),
    filingYear: yearSource ? Number(yearSource.slice(0, 4)) : null,
    // Ten characters are enough to compare, and short enough for V8 to copy. A longer part of the CSV text would keep
    // the whole piece that it was cut from in memory.
    filingDate: (row.filing_date ?? row.filling_period_end_date ?? "").slice(0, 10),
  };
}

function isNewerReport(report: BedbugReport, other: BedbugReport): boolean {
  const year = report.filingYear ?? 0;
  const otherYear = other.filingYear ?? 0;
  return year > otherYear || (year === otherYear && report.filingDate > other.filingDate);
}

function keepLatestBedbugReports(latestByBbl: Map<string, BedbugReport>, rows: BedbugRow[], findBbl: FindBbl): void {
  for (const row of rows) {
    const bbl = findBbl(bedbugReference(row));
    if (!bbl) continue;
    const report = parseBedbugReport(row);
    const latest = latestByBbl.get(bbl);
    if (!latest || isNewerReport(report, latest)) latestByBbl.set(bbl, report);
  }
}

async function fetchCityFindings(
  fetchImpl: StandaloneFetch,
  findBbl: FindBbl,
  checkedOn: string,
): Promise<CityFindings> {
  const findings: CityFindings = {
    violations: new Map(),
    heatComplaints: new Map(),
    bedbugReports: new Map(),
    rowsFetched: 0,
  };

  const violationGroup = "buildingid,bbl,boroid,block,lot,class";
  const violationRows = fetchCityRows<ViolationRow>(fetchImpl, VIOLATIONS_URL, {
    $select: `${violationGroup},count(*) as violation_count`,
    $where: "violationstatus='Open'",
    $group: violationGroup,
  });
  for await (const rows of violationRows) {
    addViolations(findings.violations, rows, findBbl);
    findings.rowsFetched += rows.length;
  }

  const oneYearOfComplaints = `received_date >= '${oneYearBefore(checkedOn)}' AND received_date <= '${checkedOn}T23:59:59'`;
  const complaintGroup = "building_id,borough,block,lot";
  const complaintRows = fetchCityRows<ComplaintRow>(fetchImpl, COMPLAINTS_URL, {
    // The dataset has one row per problem, so a complaint about three rooms takes three rows.
    $select: `${complaintGroup},count(distinct complaint_id) as complaint_count`,
    $where: `major_category='HEAT/HOT WATER' AND ${oneYearOfComplaints}`,
    $group: complaintGroup,
  });
  for await (const rows of complaintRows) {
    addHeatComplaints(findings.heatComplaints, rows, findBbl);
    findings.rowsFetched += rows.length;
  }

  const bedbugRows = fetchCityRows<BedbugRow>(fetchImpl, BEDBUGS_URL, {
    // "filling_period_end_date" is the city's own spelling. "filing_..." fails with HTTP 400.
    $select: "building_id,bbl,infested_dwelling_unit_count,filing_date,filling_period_end_date",
    // The first of two equally recent reports wins, as in the importer, which reads them in this order too.
    $order: ":id",
  });
  for await (const rows of bedbugRows) {
    keepLatestBedbugReports(findings.bedbugReports, rows, findBbl);
    findings.rowsFetched += rows.length;
  }

  return findings;
}

/**
 * Fails when a total is less than half of what the table holds. Then the city sent only part of a dataset, or the
 * buildings table lost rows. Without this check, buildings without city rows would get counts of 0.
 */
async function assertNoSharpDrop(db: D1Database, findings: CityFindings): Promise<void> {
  const stored = await db
    .prepare(
      `SELECT TOTAL(open_violations_total) AS violations, TOTAL(heat_complaints_12m) AS complaints,
              COUNT(bedbug_filing_year) AS bedbug_buildings
       FROM building_record`,
    )
    .first<{ violations: number; complaints: number; bedbug_buildings: number }>();
  if (!stored) return;

  let violations = 0;
  for (const counts of findings.violations.values()) violations += counts.total;
  let complaints = 0;
  for (const count of findings.heatComplaints.values()) complaints += count;

  const totals = [
    { name: "open violations", found: violations, stored: stored.violations },
    { name: "heat complaints", found: complaints, stored: stored.complaints },
    { name: "buildings with a bedbug report", found: findings.bedbugReports.size, stored: stored.bedbug_buildings },
  ];
  for (const total of totals) {
    if (total.found < total.stored / 2) {
      throw new Error(`Matched only ${total.found} ${total.name}, but building_record holds ${total.stored}`);
    }
  }
}

function toRecord({ bbl, isRegistered }: Building, findings: CityFindings): BuildingRecord {
  if (!isRegistered) {
    // No counts, so the page says "no record" and never "none".
    return { bbl, isRegistered, violations: null, heatComplaints: null, bedbugReport: null };
  }
  return {
    bbl,
    isRegistered,
    violations: findings.violations.get(bbl) ?? { total: 0, a: 0, b: 0, c: 0 },
    heatComplaints: findings.heatComplaints.get(bbl) ?? 0,
    bedbugReport: findings.bedbugReports.get(bbl) ?? null,
  };
}

/**
 * Leaves a row alone when its values are the same. D1 bills an upsert of an unchanged row as four written rows,
 * one for the table and one for each index, and most buildings do not change in a day.
 */
const UPSERT_CHANGED_VALUES_SQL = `
  INSERT INTO building_record (
    bbl, hpd_registered, open_violations_total, open_violations_a, open_violations_b, open_violations_c,
    heat_complaints_12m, bedbug_infested_units, bedbug_filing_year
  )
  SELECT
    value ->> 'bbl', value ->> 'isRegistered', value ->> '$.violations.total', value ->> '$.violations.a',
    value ->> '$.violations.b', value ->> '$.violations.c', value ->> 'heatComplaints',
    value ->> '$.bedbugReport.infestedUnits', value ->> '$.bedbugReport.filingYear'
  FROM json_each(?)
  WHERE true -- SQLite needs a WHERE here, or it reads ON CONFLICT as part of a join.
  ON CONFLICT(bbl) DO UPDATE SET
    hpd_registered = excluded.hpd_registered,
    open_violations_total = excluded.open_violations_total,
    open_violations_a = excluded.open_violations_a,
    open_violations_b = excluded.open_violations_b,
    open_violations_c = excluded.open_violations_c,
    heat_complaints_12m = excluded.heat_complaints_12m,
    bedbug_infested_units = excluded.bedbug_infested_units,
    bedbug_filing_year = excluded.bedbug_filing_year
  WHERE
    (building_record.hpd_registered, building_record.open_violations_total, building_record.open_violations_a,
     building_record.open_violations_b, building_record.open_violations_c, building_record.heat_complaints_12m,
     building_record.bedbug_infested_units, building_record.bedbug_filing_year)
    IS NOT
    (excluded.hpd_registered, excluded.open_violations_total, excluded.open_violations_a,
     excluded.open_violations_b, excluded.open_violations_c, excluded.heat_complaints_12m,
     excluded.bedbug_infested_units, excluded.bedbug_filing_year)`;

const SET_CHECKED_DATES_SQL = `
  UPDATE building_record
  SET violations_checked_at = ?1, complaints_checked_at = ?1, bedbug_checked_at = ?1
  WHERE bbl IN (SELECT value ->> 'bbl' FROM json_each(?2))`;

async function writeRecords(
  db: D1Database,
  buildings: Building[],
  findings: CityFindings,
  checkedOn: string,
): Promise<void> {
  for (let start = 0; start < buildings.length; start += RECORDS_PER_WRITE) {
    const records = buildings.slice(start, start + RECORDS_PER_WRITE).map((building) => toRecord(building, findings));
    const recordsJson = JSON.stringify(records);
    // A batch is one transaction, so a row never has new values with an old date.
    await db.batch([
      db.prepare(UPSERT_CHANGED_VALUES_SQL).bind(recordsJson),
      db.prepare(SET_CHECKED_DATES_SQL).bind(checkedOn, recordsJson),
    ]);
  }
}

export const runHpdBuildingRecord: PipelineHandler = async (ctx) => {
  const checkedOn = dateInNewYork(ctx.nowIso);
  const buildings = await loadBuildings(ctx.db);
  if (buildings.length === 0) throw new Error("The buildings table is empty");
  const findings = await fetchCityFindings(ctx.fetchImpl, createBblFinder(buildings), checkedOn);
  await assertNoSharpDrop(ctx.db, findings);
  if (!ctx.dryRun) {
    await writeRecords(ctx.db, buildings, findings, checkedOn);
    await refreshManagerViolationRates(ctx.db, checkedOn);
  }

  const registeredCount = buildings.filter((building) => building.isRegistered).length;
  return {
    recordsFetched: findings.rowsFetched,
    recordsUpserted: buildings.length,
    recordsSkipped: 0,
    // Every run covers all buildings, so there is no cursor. The runner keeps an old one, which nothing reads.
    nextCursor: null,
    summary: `Synced HPD violations, heat, and bedbugs for ${buildings.length} buildings, ${registeredCount} of them on the HPD register.`,
    sourceTable: "building_record",
    sourceTitle: "NYC HPD Violations, Heat & Bedbugs (Socrata)",
    sourceUrl: SOURCE_URL,
  };
};
