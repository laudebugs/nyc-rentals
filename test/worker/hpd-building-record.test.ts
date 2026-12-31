import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error The importer is plain JavaScript without type declarations.
import { aggregateBuildingRecords } from "../../scripts/ingest/ingest_building_record.mjs";
import { runPipelineById } from "../../src/worker/ingest/runner";
import { type CityDatasetId, type CityRow, createFakeCityFetch } from "./fake-city-data";
import { createMigratedDb, createSqliteD1Adapter } from "./sqlite-d1";

const TODAY = "2026-12-31";
const BBL = "1020387501";
const HPD_ID = "972807";

interface Building {
  bbl: string;
  hpd_building_id: string | null;
  hpd_registration_id: string | null;
}

const registered = (bbl: string, hpdBuildingId: string): Building => ({
  bbl,
  hpd_building_id: hpdBuildingId,
  hpd_registration_id: `R${hpdBuildingId}`,
});
const unregistered = (bbl: string): Building => ({ bbl, hpd_building_id: null, hpd_registration_id: null });

let nextId = 1;
const newId = () => String(nextId++);

const violation = (columns: CityRow): CityRow => ({
  violationid: newId(),
  buildingid: HPD_ID,
  bbl: BBL,
  boroid: "1",
  block: "2038",
  lot: "7501",
  class: "B",
  violationstatus: "Open",
  ...columns,
});
const heatProblem = (columns: CityRow): CityRow => ({
  problem_id: newId(),
  complaint_id: newId(),
  building_id: HPD_ID,
  bbl: BBL,
  borough: "MANHATTAN",
  block: "2038",
  lot: "7501",
  major_category: "HEAT/HOT WATER",
  received_date: "2026-11-15T00:00:00.000",
  ...columns,
});
const bedbugReport = (columns: CityRow): CityRow => ({
  building_id: HPD_ID,
  bbl: BBL,
  infested_dwelling_unit_count: "0",
  ...columns,
});

let db: DatabaseSync;

beforeEach(() => {
  db = createMigratedDb();
});

function addBuildings(buildings: Building[]) {
  const insert = db.prepare(
    "INSERT INTO buildings (bbl, borough, hpd_building_id, hpd_registration_id, retrieved_on) VALUES (?, 'Any', ?, ?, ?)",
  );
  for (const { bbl, hpd_building_id, hpd_registration_id } of buildings) {
    insert.run(bbl, hpd_building_id, hpd_registration_id, TODAY);
  }
}

function runPipeline(
  cityRows: Partial<Record<CityDatasetId, CityRow[]>>,
  { now = `${TODAY}T07:00:00Z`, dryRun = false } = {},
) {
  return runPipelineById(createSqliteD1Adapter(db), "hpd-building-record", {
    trigger: "cron",
    dryRun,
    fetchImpl: createFakeCityFetch(cityRows),
    nowMs: Date.parse(now),
  });
}

const readRecords = () =>
  db
    .prepare("SELECT * FROM building_record ORDER BY bbl")
    .all()
    .map((row) => ({ ...row }));
const readRecord = (bbl: string) => readRecords().find((record) => record.bbl === bbl);

describe("daily HPD building record", () => {
  it("writes the same rows as the importer for the same city data", async () => {
    const buildings = [
      registered(BBL, HPD_ID),
      registered("3011770007", "388918"),
      registered("3017157503", "842965"),
      registered("4000010001", "500"),
      { bbl: "4000010002", hpd_building_id: null, hpd_registration_id: "R501" },
      unregistered("5000010001"),
    ];
    const violations = [
      violation({ class: "A" }),
      violation({ class: "C" }),
      violation({ class: "I" }),
      violation({ violationstatus: "Close" }),
      // The city gives this row a BBL that is not in the table, so only its lot leads to the building.
      violation({ buildingid: "809510", bbl: "3011770011", boroid: "3", block: "1177", lot: "7" }),
      violation({ buildingid: "842965", bbl: "0", boroid: "3", block: "1715", lot: "7503" }),
      // A second HPD building on a lot: its ID is not in the table, but its BBL is.
      violation({ buildingid: "998", block: "9999" }),
      // The building of this row is outside the HPD register, so it must keep NULL counts.
      violation({ buildingid: "999", bbl: "5000010001", boroid: "5", block: "1", lot: "1" }),
    ];
    const complaints = [
      heatProblem({ complaint_id: "C1" }),
      heatProblem({ complaint_id: "C1" }),
      heatProblem({ received_date: "2025-12-31T00:00:00.000" }),
      heatProblem({ received_date: "2025-12-30T00:00:00.000" }),
      heatProblem({ received_date: "2027-01-01T00:00:00.000" }),
      heatProblem({ major_category: "PLUMBING" }),
      heatProblem({ building_id: "809510", bbl: "3011770011", borough: "BROOKLYN", block: "1177", lot: "7" }),
    ];
    const bedbugs = [
      bedbugReport({ filing_date: "2025-12-30", filling_period_end_date: "2025-10-31" }),
      bedbugReport({
        filing_date: "2027-01-05",
        filling_period_end_date: "2026-10-31",
        infested_dwelling_unit_count: "2",
      }),
      bedbugReport({ building_id: "998", bbl: "4000010001", filing_date: "2024-12-01" }),
    ];
    addBuildings(buildings);

    const run = await runPipeline({ "wvxf-dwi5": violations, "ygpa-z7cr": complaints, "wz6d-d3jb": bedbugs });

    expect(run).toMatchObject({ status: "succeeded", errorMessage: null });
    expect(readRecords()).toEqual(
      aggregateBuildingRecords(buildings, { violations, complaints, bedbugs, checkedAt: TODAY }),
    );
    expect(readRecord(BBL)).toMatchObject({
      open_violations_total: 4,
      heat_complaints_12m: 2,
      bedbug_infested_units: 2,
      bedbug_filing_year: 2026,
    });
    expect(readRecord("3011770007")).toMatchObject({ open_violations_total: 1, heat_complaints_12m: 1 });
  });

  it("counts a heat complaint once, and leaves out other kinds of complaint", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    await runPipeline({
      "ygpa-z7cr": [
        heatProblem({ complaint_id: "C1" }),
        heatProblem({ complaint_id: "C1" }),
        heatProblem({ complaint_id: "C2" }),
        heatProblem({ complaint_id: "C3", major_category: "PAINT/PLASTER" }),
      ],
    });
    expect(readRecord(BBL)?.heat_complaints_12m).toBe(2);
  });

  it("writes 0 for a registered building with no problems, and NULL for one outside the register", async () => {
    addBuildings([registered(BBL, HPD_ID), unregistered("5000010001")]);
    // An earlier run counted this building as registered.
    db.exec(`INSERT INTO building_record (bbl, hpd_registered, open_violations_total, bedbug_infested_units)
             VALUES ('5000010001', 1, 0, 4)`);
    await runPipeline({});
    expect(readRecord(BBL)).toMatchObject({ hpd_registered: 1, open_violations_total: 0, heat_complaints_12m: 0 });
    expect(readRecord("5000010001")).toEqual({
      bbl: "5000010001",
      hpd_registered: 0,
      open_violations_total: null,
      open_violations_a: null,
      open_violations_b: null,
      open_violations_c: null,
      heat_complaints_12m: null,
      bedbug_infested_units: null,
      bedbug_filing_year: null,
      violations_checked_at: TODAY,
      complaints_checked_at: TODAY,
      bedbug_checked_at: TODAY,
    });
  });

  it("takes the bedbug year from the end of the filing period, not from the filing date", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    await runPipeline({
      "wz6d-d3jb": [bedbugReport({ filing_date: "2026-01-12", filling_period_end_date: "2025-10-31" })],
    });
    expect(readRecord(BBL)?.bedbug_filing_year).toBe(2025);
  });

  it("finds the latest bedbug report of every building when the batch has hundreds of reports", async () => {
    const buildings = Array.from({ length: 40 }, (_, i) => registered(String(1000010001 + i), String(100 + i)));
    const years = Array.from({ length: 10 }, (_, i) => String(2017 + i));
    addBuildings(buildings);
    await runPipeline({
      "wz6d-d3jb": buildings.flatMap(({ bbl }, i) =>
        // Half the buildings stopped reporting in 2021, so a short answer would leave them out.
        years
          .slice(0, i % 2 === 0 ? 10 : 5)
          .map((year) => bedbugReport({ building_id: String(100 + i), bbl, filling_period_end_date: `${year}-10-31` })),
      ),
    });
    expect(readRecords().map((record) => record.bedbug_filing_year)).toEqual(
      buildings.map((_, i) => (i % 2 === 0 ? 2026 : 2021)),
    );
  });

  it("counts a row for the building of its HPD ID, even when its BBL names another", async () => {
    // 40 buildings fill the batch, so the building that owns the row is outside it.
    const batch = Array.from({ length: 40 }, (_, i) => registered(String(1000010001 + i), String(100 + i)));
    addBuildings([...batch, registered("4000010001", "500")]);
    await runPipeline({
      "wvxf-dwi5": [violation({ buildingid: "500", bbl: "1000010001", block: "1", lot: "1" })],
    });
    expect(readRecord("1000010001")?.open_violations_total).toBe(0);
  });

  it("fails without writing when the city may have left out rows", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    const run = await runPipeline({
      "wz6d-d3jb": Array.from({ length: 5000 }, () => bedbugReport({ filing_date: "2025-12-30" })),
    });
    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("returned 5000 rows") });
    expect(readRecords()).toEqual([]);
  });

  it("dates an evening run with New York's day, and looks back one year from it", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    await runPipeline(
      { "ygpa-z7cr": [heatProblem({ received_date: "2026-01-15T00:00:00.000" })] },
      { now: "2027-01-16T01:00:00Z" },
    );
    expect(readRecord(BBL)).toMatchObject({ heat_complaints_12m: 1, complaints_checked_at: "2027-01-15" });
  });

  it("looks back to 28 February from a leap day", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    await runPipeline(
      {
        "ygpa-z7cr": [
          heatProblem({ received_date: "2027-02-28T00:00:00.000" }),
          heatProblem({ received_date: "2027-02-27T00:00:00.000" }),
        ],
      },
      { now: "2028-02-29T07:00:00Z" },
    );
    expect(readRecord(BBL)?.heat_complaints_12m).toBe(1);
  });

  it("covers a batch in which no building has an HPD building ID", async () => {
    addBuildings([{ bbl: BBL, hpd_building_id: null, hpd_registration_id: "R1" }]);
    await runPipeline({ "wvxf-dwi5": [violation({})] });
    expect(readRecord(BBL)?.open_violations_total).toBe(1);
  });

  it("writes nothing in a dry run", async () => {
    addBuildings([registered(BBL, HPD_ID), unregistered("5000010001")]);
    const run = await runPipeline({ "wvxf-dwi5": [violation({})] }, { dryRun: true });
    expect(run).toMatchObject({ status: "dry_run", recordsFetched: 1, recordsUpserted: 2 });
    expect(readRecords()).toEqual([]);
  });

  it("covers the next 40 buildings on each run, then starts again", async () => {
    const bbls = Array.from({ length: 41 }, (_, i) => String(1000010001 + i));
    addBuildings(bbls.map(unregistered));
    const upsertedPerRun = [];
    for (let run = 0; run < 3; run += 1) upsertedPerRun.push((await runPipeline({}))?.recordsUpserted);
    expect(upsertedPerRun).toEqual([40, 1, 40]);
    expect(readRecords().map((record) => record.bbl)).toEqual(bbls);
  });
});
