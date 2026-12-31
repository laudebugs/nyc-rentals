/**
 * Counts housing court cases, renovation permits and evictions for every building, from the city's open data.
 * A run reads the whole city and replaces the table, so a case that grows too old drops out by itself.
 */
import { type BuildingReference, createBblFinder, type FindBbl, fetchCityRows, loadBuildings } from "./city-buildings";
import {
  BOROUGH_CODE_BY_CITY_NAME,
  dateInNewYork,
  makeBbl,
  type PipelineHandler,
  type StandaloneFetch,
  toFiniteNumber,
  yearsBefore,
} from "./pipeline-helpers";

const SOURCE_URL = "https://data.cityofnewyork.us/resource/59kj-x8nc.json";
const COURT_CASES_URL = "https://data.cityofnewyork.us/resource/59kj-x8nc.csv";
const EVICTIONS_URL = "https://data.cityofnewyork.us/resource/6z8x-wfk4.csv";
/** The city moved permits to DOB NOW. In 2026 the older system still gave out about 5,000. */
const DOB_NOW_PERMITS_URL = "https://data.cityofnewyork.us/resource/rbx6-tga4.csv";
/** What each DOB NOW job is for. The permits do not say. */
const DOB_NOW_JOBS_URL = "https://data.cityofnewyork.us/resource/w9ak-ipjd.csv";
const OLDER_PERMITS_URL = "https://data.cityofnewyork.us/resource/ipu4-2q9a.csv";

/** Work inside a building. Sheds, scaffolds, fences, signs and the like are left out. */
const RENOVATION_WORK = [
  "General Construction",
  "Plumbing",
  "Mechanical Systems",
  "Structural",
  "Sprinklers",
  "Standpipe",
  "Foundation",
  "Boiler Equipment",
];
/** These jobs get the same permits for plumbing and structure as a renovation does. */
const OTHER_JOB_TYPES = ["New Building", "ALT-CO - New Building with Existing Elements to Remain", "Full Demolition"];
/** Travels as one JSON parameter of about 1 MB. D1 allows 2 MB. */
const SIGNALS_PER_WRITE = 10_000;

interface CourtCaseRow {
  buildingid?: string;
  bbl?: string;
  casestatus?: string;
  case_count?: string;
}

interface EvictionRow {
  bin?: string;
  bbl?: string;
  case_count?: string;
}

interface DobNowPermitRow {
  bin?: string;
  bbl?: string;
  job_filing_number?: string;
}

interface DobNowJobRow {
  job_filing_number?: string;
}

interface OlderPermitRow {
  bin__?: string;
  borough?: string;
  block?: string;
  lot?: string;
  job__?: string;
  issuance_date?: string;
}

/** Written as JSON: `INSERT_SIGNALS_SQL` reads these field names. */
interface BuildingSignals {
  bbl: string;
  courtCases: number;
  openCourtCases: number;
  renovationJobs: number;
  evictions: number;
}

/** Some city rows carry a date in the future, so both ends count. */
const isBetween = (column: string, from: string, to: string) =>
  `${column} >= '${from}' AND ${column} <= '${to}T23:59:59'`;

const quoteList = (values: string[]) => values.map((value) => `'${value}'`).join(",");

/** "M08021228-I1" is the first filing of job M08021228. */
const jobOfFiling = (filingNumber: string | undefined) => filingNumber?.split("-")[0];

/** The older permits write a day as "06/17/2026". */
function parseUsDate(text: string): string {
  const [month, day, year] = text.split("/");
  return `${year}-${month}-${day}`;
}

class CitySignals {
  readonly byBbl = new Map<string, BuildingSignals>();
  rowsFetched = 0;
  /** Rows about a building that is not in our table, or that name no building. */
  rowsWithoutBuilding = 0;
  /** A job often has several permits, and an owner may file one job in parts, so each job counts once. */
  private readonly countedJobs = new Set<string>();

  constructor(private readonly findBbl: FindBbl) {}

  private of(reference: BuildingReference): BuildingSignals | null {
    const bbl = this.findBbl(reference);
    if (!bbl) {
      this.rowsWithoutBuilding += 1;
      return null;
    }
    let signals = this.byBbl.get(bbl);
    if (!signals) {
      signals = { bbl, courtCases: 0, openCourtCases: 0, renovationJobs: 0, evictions: 0 };
      this.byBbl.set(bbl, signals);
    }
    return signals;
  }

  addCourtCases(row: CourtCaseRow) {
    const signals = this.of({ hpdBuildingId: row.buildingid, bbl: row.bbl });
    if (!signals) return;
    const count = toFiniteNumber(row.case_count) ?? 0;
    signals.courtCases += count;
    if (row.casestatus?.includes("PENDING")) signals.openCourtCases += count;
  }

  addEvictions(row: EvictionRow) {
    const signals = this.of({ bin: row.bin, bbl: row.bbl });
    if (signals) signals.evictions += toFiniteNumber(row.case_count) ?? 0;
  }

  addJob(job: string | undefined, reference: BuildingReference) {
    if (!job || this.countedJobs.has(job)) return;
    const signals = this.of(reference);
    if (!signals) return;
    this.countedJobs.add(job);
    signals.renovationJobs += 1;
  }
}

async function readCourtCasesAndEvictions(fetchImpl: StandaloneFetch, signals: CitySignals, today: string) {
  const caseGroup = "buildingid,bbl,casestatus";
  const courtCases = fetchCityRows<CourtCaseRow>(fetchImpl, COURT_CASES_URL, {
    $select: `${caseGroup},count(*) as case_count`,
    // CONH is an owner's request for a certificate, not a case against the owner.
    $where: `${isBetween("caseopendate", yearsBefore(today, 2), today)} AND casetype != 'CONH'`,
    $group: caseGroup,
  });
  for await (const rows of courtCases) {
    for (const row of rows) signals.addCourtCases(row);
    signals.rowsFetched += rows.length;
  }

  const evictions = fetchCityRows<EvictionRow>(fetchImpl, EVICTIONS_URL, {
    // One case can have several rows.
    $select: "bin,bbl,count(distinct court_index_number) as case_count",
    // An ejectment removes someone who was never a tenant.
    $where: `${isBetween("executed_date", yearsBefore(today, 2), today)} AND residential_commercial_ind = 'Residential' AND ejectment = 'Not an Ejectment'`,
    $group: "bin,bbl",
  });
  for await (const rows of evictions) {
    for (const row of rows) signals.addEvictions(row);
    signals.rowsFetched += rows.length;
  }
}

async function readPermits(fetchImpl: StandaloneFetch, signals: CitySignals, today: string) {
  const oneYearAgo = yearsBefore(today, 1);

  const otherJobs = new Set<string | undefined>();
  const otherJobRows = fetchCityRows<DobNowJobRow>(fetchImpl, DOB_NOW_JOBS_URL, {
    $select: "job_filing_number",
    $where: `job_type IN (${quoteList(OTHER_JOB_TYPES)})`,
  });
  for await (const rows of otherJobRows) {
    for (const row of rows) otherJobs.add(jobOfFiling(row.job_filing_number));
    signals.rowsFetched += rows.length;
  }

  const permitGroup = "bin,bbl,job_filing_number";
  const dobNowPermits = fetchCityRows<DobNowPermitRow>(fetchImpl, DOB_NOW_PERMITS_URL, {
    $select: permitGroup,
    $where: `${isBetween("issued_date", oneYearAgo, today)} AND work_type IN (${quoteList(RENOVATION_WORK)})`,
    $group: permitGroup,
  });
  for await (const rows of dobNowPermits) {
    for (const row of rows) {
      const job = jobOfFiling(row.job_filing_number);
      if (!otherJobs.has(job)) signals.addJob(job, { bin: row.bin, bbl: row.bbl });
    }
    signals.rowsFetched += rows.length;
  }

  const olderPermits = fetchCityRows<OlderPermitRow>(fetchImpl, OLDER_PERMITS_URL, {
    $select: "bin__,borough,block,lot,job__,issuance_date",
    // The dataset holds its dates as text, so the city can only compare the year. A1 and A2 are alterations.
    $where: `job_type IN ('A1','A2') AND (issuance_date LIKE '%/${today.slice(0, 4)}' OR issuance_date LIKE '%/${oneYearAgo.slice(0, 4)}')`,
  });
  for await (const rows of olderPermits) {
    for (const row of rows) {
      const issuedOn = parseUsDate(row.issuance_date ?? "");
      if (issuedOn < oneYearAgo || issuedOn > today) continue;
      const lotBbl = makeBbl(BOROUGH_CODE_BY_CITY_NAME.get(row.borough ?? ""), row.block, row.lot);
      signals.addJob(row.job__, { bin: row.bin__, lotBbl });
    }
    signals.rowsFetched += rows.length;
  }
}

/** Fails when a total is less than half of what the table holds, because then the city sent only part of a dataset. */
async function assertNoSharpDrop(db: D1Database, signals: BuildingSignals[]): Promise<void> {
  const stored = await db
    .prepare(
      `SELECT TOTAL(court_cases_24m) AS courtCases, TOTAL(renovation_jobs_12m) AS renovationJobs,
              TOTAL(evictions_24m) AS evictions
       FROM building_signals`,
    )
    .first<Pick<BuildingSignals, "courtCases" | "renovationJobs" | "evictions">>();
  if (!stored) return;
  for (const kind of ["courtCases", "renovationJobs", "evictions"] as const) {
    const found = signals.reduce((total, building) => total + building[kind], 0);
    if (found < stored[kind] / 2) {
      throw new Error(`Matched only ${found} for ${kind}, but building_signals holds ${stored[kind]}`);
    }
  }
}

const INSERT_SIGNALS_SQL = `
  INSERT INTO building_signals (bbl, court_cases_24m, court_cases_open, renovation_jobs_12m, evictions_24m)
  SELECT value ->> 'bbl', value ->> 'courtCases', value ->> 'openCourtCases', value ->> 'renovationJobs',
         value ->> 'evictions'
  FROM json_each(?)`;

async function replaceSignals(db: D1Database, signals: BuildingSignals[]): Promise<void> {
  const statements = [db.prepare("DELETE FROM building_signals")];
  for (let start = 0; start < signals.length; start += SIGNALS_PER_WRITE) {
    const signalsJson = JSON.stringify(signals.slice(start, start + SIGNALS_PER_WRITE));
    statements.push(db.prepare(INSERT_SIGNALS_SQL).bind(signalsJson));
  }
  // A batch is one transaction, so nobody ever reads a half-filled table.
  await db.batch(statements);
}

export const runBuildingSignals: PipelineHandler = async (ctx) => {
  const today = dateInNewYork(ctx.nowIso);
  const buildings = await loadBuildings(ctx.db);
  if (buildings.length === 0) throw new Error("The buildings table is empty");
  const city = new CitySignals(createBblFinder(buildings));
  await readCourtCasesAndEvictions(ctx.fetchImpl, city, today);
  await readPermits(ctx.fetchImpl, city, today);
  const signals = [...city.byBbl.values()];
  await assertNoSharpDrop(ctx.db, signals);
  if (!ctx.dryRun) await replaceSignals(ctx.db, signals);

  return {
    recordsFetched: city.rowsFetched,
    recordsUpserted: signals.length,
    recordsSkipped: city.rowsWithoutBuilding,
    // Every run covers all buildings, so there is no cursor.
    nextCursor: null,
    summary: `Found court cases, permits or evictions for ${signals.length} of ${buildings.length} buildings.`,
    sourceTable: "building_signals",
    sourceTitle: "NYC housing court cases, permits and evictions (Socrata)",
    sourceUrl: SOURCE_URL,
  };
};
