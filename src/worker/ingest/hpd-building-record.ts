/**
 * Refreshes `building_record` for every building: open HPD violations, heat complaints and bedbug reports.
 * It must write the same values as `scripts/ingest/ingest_building_record.mjs`, which filled the table.
 *
 * A run reads the whole city. The city groups its rows itself, so that takes about 25 requests, where asking
 * building by building takes thousands.
 */
import {
  BOROUGH_BY_CODE,
  buildSocrataUrl,
  dateInNewYork,
  fetchJson,
  makeBbl,
  type PipelineHandler,
  type StandaloneFetch,
  toFiniteNumber,
} from "./pipeline-helpers";

const VIOLATIONS_URL = "https://data.cityofnewyork.us/resource/wvxf-dwi5.json";
const COMPLAINTS_URL = "https://data.cityofnewyork.us/resource/ygpa-z7cr.json";
const BEDBUGS_URL = "https://data.cityofnewyork.us/resource/wz6d-d3jb.json";

/** 50,000 rows are up to 9 MB. A Worker has 128 MB of memory, so larger pages are a risk. */
const CITY_PAGE_SIZE = 50_000;
/** Far above the 16 pages of the largest dataset, so reaching it means that the pages never end. */
const MAX_CITY_PAGES = 100;
/** The city groups all open violations again for every page, which took up to 70 seconds. */
const CITY_PAGE_TIMEOUT_MS = 90_000;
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

/** What the city's three datasets say, by BBL. A building without rows is missing. */
interface CityFindings {
  violations: Map<string, ViolationCounts>;
  heatComplaints: Map<string, number>;
  bedbugReports: Map<string, BedbugReport>;
  rowsFetched: number;
}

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
 * Yields every row that a query matches, one page at a time, so that only one page is in memory.
 * The query needs an `$order` that puts each row in a fixed place, or pages can repeat rows and leave others out.
 */
async function* fetchCityPages<Row>(
  fetchImpl: StandaloneFetch,
  datasetUrl: string,
  query: { $select: string; $order: string; $where?: string; $group?: string },
): AsyncGenerator<Row[]> {
  for (let page = 0; page < MAX_CITY_PAGES; page += 1) {
    const url = buildSocrataUrl(datasetUrl, {
      ...query,
      $limit: String(CITY_PAGE_SIZE),
      $offset: String(page * CITY_PAGE_SIZE),
    });
    const rows = await fetchJson<Row[]>(fetchImpl, url, CITY_PAGE_TIMEOUT_MS);
    yield rows;
    if (rows.length < CITY_PAGE_SIZE) return;
  }
  throw new Error(`${datasetUrl} still had rows after ${MAX_CITY_PAGES} pages`);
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
    filingDate: row.filing_date ?? row.filling_period_end_date ?? "",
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

/** Reads the datasets one after the other, because pages of all three at once could fill the memory. */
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
  const violationPages = fetchCityPages<ViolationRow>(fetchImpl, VIOLATIONS_URL, {
    $select: `${violationGroup},count(*) as violation_count`,
    $where: "violationstatus='Open'",
    $group: violationGroup,
    $order: violationGroup,
  });
  for await (const rows of violationPages) {
    addViolations(findings.violations, rows, findBbl);
    findings.rowsFetched += rows.length;
  }

  const complaintGroup = "building_id,borough,block,lot";
  const complaintPages = fetchCityPages<ComplaintRow>(fetchImpl, COMPLAINTS_URL, {
    // The dataset has one row per problem, so a complaint about three rooms takes three rows.
    $select: `${complaintGroup},count(distinct complaint_id) as complaint_count`,
    $where: `major_category='HEAT/HOT WATER' AND received_date >= '${oneYearBefore(checkedOn)}' AND received_date <= '${checkedOn}T23:59:59'`,
    $group: complaintGroup,
    $order: complaintGroup,
  });
  for await (const rows of complaintPages) {
    addHeatComplaints(findings.heatComplaints, rows, findBbl);
    findings.rowsFetched += rows.length;
  }

  const bedbugPages = fetchCityPages<BedbugRow>(fetchImpl, BEDBUGS_URL, {
    // "filling_period_end_date" is the city's own spelling. "filing_..." fails with HTTP 400.
    $select: "building_id,bbl,infested_dwelling_unit_count,filing_date,filling_period_end_date",
    // The first of two equally recent reports wins, as in the importer, which reads them in this order too.
    $order: ":id",
  });
  for await (const rows of bedbugPages) {
    keepLatestBedbugReports(findings.bedbugReports, rows, findBbl);
    findings.rowsFetched += rows.length;
  }

  return findings;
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
  const findings = await fetchCityFindings(ctx.fetchImpl, createBblFinder(buildings), checkedOn);
  if (!ctx.dryRun) await writeRecords(ctx.db, buildings, findings, checkedOn);

  const registeredCount = buildings.filter((building) => building.isRegistered).length;
  return {
    recordsFetched: findings.rowsFetched,
    recordsUpserted: buildings.length,
    recordsSkipped: 0,
    // Every run covers all buildings, so there is no place to go on from.
    nextCursor: null,
    summary: `Synced HPD violations, heat, and bedbugs for ${buildings.length} buildings, ${registeredCount} of them on the HPD register.`,
    sourceTable: "building_record",
    sourceTitle: "NYC HPD Violations, Heat & Bedbugs (Socrata)",
    sourceUrl: VIOLATIONS_URL,
  };
};
