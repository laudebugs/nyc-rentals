import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import type { BuildingDetailResponse } from "../../src/shared/types";
import { handleBuildingDetail } from "../../src/worker/api/building-detail";
import { runPipelineById } from "../../src/worker/ingest/runner";
import { type CityDatasetId, type CityRow, createFakeCityFetch } from "./fake-city-data";
import { createMigratedDb, createSqliteD1Adapter } from "./sqlite-d1";

const BBL = "1010007501";
const BIN = "1000001";
const HPD_ID = "77001";
const BBL_WITHOUT_BIN = "3020000010";

let nextId = 1;
const newId = () => String(nextId++);

const courtCase = (columns: CityRow): CityRow => ({
  buildingid: HPD_ID,
  bbl: BBL,
  casetype: "Heat and Hot Water",
  caseopendate: "2026-03-02T00:00:00.000",
  casestatus: "CLOSED",
  ...columns,
});
const eviction = (columns: CityRow): CityRow => ({
  court_index_number: newId(),
  executed_date: "2026-03-02T00:00:00.000",
  residential_commercial_ind: "Residential",
  ejectment: "Not an Ejectment",
  bin: BIN,
  bbl: BBL,
  ...columns,
});
const dobNowPermit = (columns: CityRow): CityRow => ({
  job_filing_number: `M${newId()}-I1`,
  work_type: "Plumbing",
  issued_date: "2026-03-02T00:00:00.000",
  bin: BIN,
  bbl: BBL,
  ...columns,
});
const olderPermit = (columns: CityRow): CityRow => ({
  job__: newId(),
  job_type: "A2",
  issuance_date: "03/02/2026",
  bin__: BIN,
  borough: "MANHATTAN",
  block: "01000",
  lot: "07501",
  ...columns,
});

let db: DatabaseSync;

beforeEach(() => {
  db = createMigratedDb();
  const insert = db.prepare(
    "INSERT INTO buildings (bbl, bin, borough, hpd_building_id, retrieved_on) VALUES (?, ?, 'Any', ?, '2026-12-31')",
  );
  insert.run(BBL, BIN, HPD_ID);
  insert.run(BBL_WITHOUT_BIN, null, null);
});

/** The pipeline refuses an empty dataset, so each one always holds a row of a building that is not in the table. */
function createCityFetch(cityRows: Partial<Record<CityDatasetId, CityRow[]>>): typeof fetch {
  const elsewhere = { bin: "5999999", bbl: "5999999999" };
  return createFakeCityFetch({
    "59kj-x8nc": [courtCase({ buildingid: "0", bbl: elsewhere.bbl }), ...(cityRows["59kj-x8nc"] ?? [])],
    "6z8x-wfk4": [eviction(elsewhere), ...(cityRows["6z8x-wfk4"] ?? [])],
    "rbx6-tga4": [dobNowPermit(elsewhere), ...(cityRows["rbx6-tga4"] ?? [])],
    "w9ak-ipjd": [{ job_filing_number: "Z1-I1", job_type: "New Building" }, ...(cityRows["w9ak-ipjd"] ?? [])],
    "ipu4-2q9a": [olderPermit({ bin__: elsewhere.bin, block: "99999" }), ...(cityRows["ipu4-2q9a"] ?? [])],
  });
}

const runPipeline = (cityRows: Partial<Record<CityDatasetId, CityRow[]>>, dryRun = false) =>
  runPipelineById(createSqliteD1Adapter(db), "building-signals", {
    trigger: "cron",
    dryRun,
    fetchImpl: createCityFetch(cityRows),
    nowMs: Date.parse("2026-12-31T12:00:00Z"),
  });

const readSignals = (bbl = BBL) => {
  const row = db.prepare("SELECT * FROM building_signals WHERE bbl = ?").get(bbl);
  return row ? { ...row } : null;
};

async function readFromApi(bbl: string) {
  const response = await handleBuildingDetail(bbl, createSqliteD1Adapter(db));
  return ((await response.json()) as BuildingDetailResponse).signals;
}

describe("daily court cases, permits and evictions", () => {
  it("counts court cases from the last two years, and which are open", async () => {
    const run = await runPipeline({
      "59kj-x8nc": [
        courtCase({ caseopendate: "2024-12-31T00:00:00.000" }),
        courtCase({ casestatus: "PENDING" }),
        courtCase({ caseopendate: "2024-12-30T00:00:00.000" }),
        courtCase({ caseopendate: "2030-01-05T00:00:00.000" }),
        courtCase({ casetype: "CONH" }),
      ],
    });
    expect(run).toMatchObject({ status: "succeeded", errorMessage: null });
    expect(run?.recordsSkipped).toBe(4);
    expect(readSignals()).toMatchObject({ court_cases_24m: 2, court_cases_open: 1 });
  });

  it("counts an eviction case once, and only homes whose tenant was evicted", async () => {
    await runPipeline({
      "6z8x-wfk4": [
        eviction({ court_index_number: "LT-1" }),
        eviction({ court_index_number: "LT-1" }),
        eviction({ executed_date: "2024-12-30T00:00:00.000" }),
        eviction({ residential_commercial_ind: "Commercial" }),
        eviction({ ejectment: "Ejectment" }),
      ],
    });
    expect(readSignals()?.evictions_24m).toBe(1);
  });

  it("counts a renovation job once, from both permit systems, and no new building or demolition", async () => {
    await runPipeline({
      "rbx6-tga4": [
        dobNowPermit({ job_filing_number: "M100-I1" }),
        dobNowPermit({ job_filing_number: "M100-S2", work_type: "Structural" }),
        dobNowPermit({ job_filing_number: "M200-I1" }),
        dobNowPermit({ job_filing_number: "M300-I1" }),
        dobNowPermit({ job_filing_number: "M400-I1" }),
        dobNowPermit({ work_type: "Sidewalk Shed" }),
        dobNowPermit({ issued_date: "2025-12-30T00:00:00.000" }),
      ],
      "w9ak-ipjd": [
        { job_filing_number: "M200-I1", job_type: "Alteration" },
        { job_filing_number: "M300-I1", job_type: "New Building" },
        { job_filing_number: "M400-I1", job_type: "Full Demolition" },
      ],
      "ipu4-2q9a": [
        olderPermit({ job__: "J1" }),
        olderPermit({ job__: "J1", issuance_date: "06/02/2026" }),
        olderPermit({ issuance_date: "12/30/2025" }),
        olderPermit({ job_type: "NB" }),
      ],
    });
    expect(readSignals()?.renovation_jobs_12m).toBe(3);
  });

  it("finds a building without a BIN by its BBL or its lot", async () => {
    await runPipeline({
      "6z8x-wfk4": [eviction({ bin: "3000000", bbl: BBL_WITHOUT_BIN })],
      "ipu4-2q9a": [olderPermit({ bin__: "3000000", borough: "BROOKLYN", block: "02000", lot: "00010" })],
    });
    expect(readSignals(BBL_WITHOUT_BIN)).toMatchObject({ evictions_24m: 1, renovation_jobs_12m: 1 });
  });

  it("serves zeros for a building with nothing on file, and null before the first run", async () => {
    expect(await readFromApi(BBL_WITHOUT_BIN)).toBeNull();
    await runPipeline({ "59kj-x8nc": [courtCase({ casestatus: "PENDING" })] });
    expect(await readFromApi(BBL)).toMatchObject({ courtCases24m: 1, courtCasesOpen: 1, evictions24m: 0 });
    expect(await readFromApi(BBL_WITHOUT_BIN)).toEqual({
      courtCases24m: 0,
      courtCasesOpen: 0,
      renovationJobs12m: 0,
      evictions24m: 0,
      checkedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("drops a building whose cases have grown too old", async () => {
    await runPipeline({ "59kj-x8nc": [courtCase({ buildingid: "", bbl: BBL_WITHOUT_BIN }), courtCase({})] });
    expect(readSignals(BBL_WITHOUT_BIN)).not.toBeNull();
    await runPipeline({ "59kj-x8nc": [courtCase({})] });
    expect(readSignals(BBL_WITHOUT_BIN)).toBeNull();
  });

  it.each([
    ["59kj-x8nc", courtCase, "Matched only 1 for courtCases, but building_signals holds 3"],
    ["6z8x-wfk4", eviction, "Matched only 1 for evictions, but building_signals holds 3"],
    ["rbx6-tga4", dobNowPermit, "Matched only 1 for renovationJobs, but building_signals holds 3"],
  ] as const)(
    "keeps the old counts when %s suddenly holds less than half",
    async (datasetId, cityRow, errorMessage) => {
      await runPipeline({ [datasetId]: [cityRow({}), cityRow({}), cityRow({})] });
      const before = readSignals();
      const run = await runPipeline({ [datasetId]: [cityRow({})] });
      expect(run).toMatchObject({ status: "failed", errorMessage });
      expect(readSignals()).toEqual(before);
    },
  );

  it("writes nothing in a dry run", async () => {
    expect(await runPipeline({ "59kj-x8nc": [courtCase({})] }, true)).toMatchObject({ status: "dry_run" });
    expect(readSignals()).toBeNull();
  });
});
