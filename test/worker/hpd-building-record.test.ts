import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error The importer is plain JavaScript without type declarations.
import * as importer from "../../scripts/ingest/ingest_building_record.mjs";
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

const datedBedbugReport = (columns: CityRow): CityRow =>
  bedbugReport({ filling_period_end_date: "2026-10-31", ...columns });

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

const ROWS_OF_OTHERS = 3;
/** The pipeline refuses an empty dataset, so each one always holds a row of a building that is not in the table. */
function createCityFetch(cityRows: Partial<Record<CityDatasetId, CityRow[]>>): typeof fetch {
  const elsewhere = { bbl: "5999999999", block: "99999", lot: "9999" };
  return createFakeCityFetch({
    "wvxf-dwi5": [violation({ ...elsewhere, buildingid: "0" }), ...(cityRows["wvxf-dwi5"] ?? [])],
    "ygpa-z7cr": [heatProblem({ ...elsewhere, building_id: "0" }), ...(cityRows["ygpa-z7cr"] ?? [])],
    "wz6d-d3jb": [bedbugReport({ bbl: elsewhere.bbl, building_id: "0" }), ...(cityRows["wz6d-d3jb"] ?? [])],
  });
}

/** `fetchImpl` replaces the city, and then `cityRows` has no effect. */
function runPipeline(
  cityRows: Partial<Record<CityDatasetId, CityRow[]>>,
  { now = `${TODAY}T07:00:00Z`, dryRun = false, fetchImpl = createCityFetch(cityRows) } = {},
) {
  return runPipelineById(createSqliteD1Adapter(db), "hpd-building-record", {
    trigger: "cron",
    dryRun,
    fetchImpl,
    nowMs: Date.parse(now),
  });
}

function addEntities(links: { entity_id: string; bbl: string; role: string }[]) {
  const insertEntity = db.prepare(
    `INSERT OR IGNORE INTO entities (entity_id, entity_kind, display_name, portfolio_tier, retrieved_on)
     VALUES (?1, ?2, ?1, 'small', '${TODAY}')`,
  );
  const insertLink = db.prepare("INSERT INTO building_entities (entity_id, bbl, role) VALUES (?, ?, ?)");
  for (const { entity_id, bbl, role } of links) {
    insertEntity.run(entity_id, role);
    insertLink.run(entity_id, bbl, role);
  }
}

/** The same answer, seven bytes at a time. */
async function inPieces(response: Response): Promise<Response> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    }),
  );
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
      importer.aggregateBuildingRecords(buildings, { violations, complaints, bedbugs, checkedAt: TODAY }),
    );
    expect(readRecord(BBL)).toMatchObject({
      open_violations_total: 4,
      heat_complaints_12m: 2,
      bedbug_infested_units: 2,
      bedbug_filing_year: 2026,
    });
    expect(readRecord("3011770007")).toMatchObject({ open_violations_total: 1, heat_complaints_12m: 1 });
  });

  it("gives each managing agent the same violation rate as the importer", async () => {
    const buildings = [
      { ...registered("1000010001", "100"), units_res: 7 },
      { ...registered("1000010002", "101"), units_res: 4 },
      { ...registered("1000010003", "102"), units_res: 0 },
      { ...unregistered("5000010001"), units_res: 50 },
    ];
    addBuildings(buildings);
    for (const { bbl, units_res } of buildings) {
      db.prepare("UPDATE buildings SET units_res = ? WHERE bbl = ?").run(units_res, bbl);
    }
    const links = [
      { entity_id: "two-buildings", bbl: "1000010001", role: "agent" },
      { entity_id: "two-buildings", bbl: "1000010002", role: "agent" },
      { entity_id: "part-unregistered", bbl: "1000010001", role: "agent" },
      { entity_id: "part-unregistered", bbl: "5000010001", role: "agent" },
      { entity_id: "no-known-homes", bbl: "1000010003", role: "agent" },
      { entity_id: "only-unregistered", bbl: "5000010001", role: "agent" },
      { entity_id: "owner", bbl: "1000010001", role: "owner" },
    ];
    addEntities(links);
    // Rows of an earlier run: one to update, and one of a manager who has no registered building any more.
    db.exec(`INSERT INTO entity_violation_rates (entity_id, open_violations_total, computed_at)
             VALUES ('two-buildings', 99, '2026-12-01'), ('only-unregistered', 99, '2026-12-01')`);
    const violations = [
      violation({ buildingid: "100", class: "C" }),
      violation({ buildingid: "100", class: "A" }),
      violation({ buildingid: "101", class: "B" }),
      violation({ buildingid: "102", class: "C" }),
    ];

    await runPipeline({ "wvxf-dwi5": violations });

    const recordsByBbl = new Map(readRecords().map((record) => [record.bbl, record]));
    const expected: { entity_id: string }[] = importer.computeManagerViolationRates(
      links,
      new Map(buildings.map((building) => [building.bbl, building])),
      recordsByBbl,
      TODAY,
    );
    const rates = db
      .prepare("SELECT * FROM entity_violation_rates ORDER BY entity_id")
      .all()
      .map((row) => ({ ...row }));
    expect(rates).toEqual(expected.sort((a, b) => a.entity_id.localeCompare(b.entity_id)));
    expect(rates.map((rate) => [rate.entity_id, rate.open_violations_per_100_units])).toEqual([
      ["no-known-homes", null],
      ["part-unregistered", 28.57],
      ["two-buildings", 27.27],
    ]);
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

  it("reads an answer that arrives in pieces, cut in the middle of a line", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    const cityFetch = createCityFetch({ "wvxf-dwi5": [violation({ class: "A" }), violation({ class: "C" })] });
    const run = await runPipeline({}, { fetchImpl: async (input, init) => inPieces(await cityFetch(input, init)) });
    expect(run).toMatchObject({ status: "succeeded", recordsFetched: 2 + ROWS_OF_OTHERS });
    expect(readRecord(BBL)).toMatchObject({ open_violations_a: 1, open_violations_c: 1 });
  });

  it.each([
    ["the answer stops in the middle of a line", '"building_id","bbl"\n"972807","10203', "Incomplete CSV"],
    ["the answer is empty", "", "Incomplete CSV"],
    ["the answer has no rows", '"building_id","bbl"\n', "returned no rows"],
    ["a value holds a comma", '"building_id","bbl"\n"972807","1020387501, rear"\n', "Unsupported CSV line"],
    ["a line has too few columns", '"building_id","bbl"\n"972807"\n', "CSV line has 1 columns, not 2"],
  ])("fails without writing when %s", async (_case, bedbugCsv, errorMessage) => {
    addBuildings([registered(BBL, HPD_ID)]);
    const cityFetch = createCityFetch({});
    const run = await runPipeline(
      {},
      {
        fetchImpl: async (input, init) =>
          String(input).includes("wz6d-d3jb") ? new Response(bedbugCsv) : cityFetch(input, init),
      },
    );
    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining(errorMessage) });
    expect(readRecords()).toEqual([]);
  });

  it("counts a row for the building of its HPD ID, even when its BBL names another", async () => {
    addBuildings([registered("1000010001", "100"), registered("4000010001", "500")]);
    await runPipeline({
      "wvxf-dwi5": [violation({ buildingid: "500", bbl: "1000010001", block: "1", lot: "1" })],
    });
    expect(readRecord("1000010001")?.open_violations_total).toBe(0);
    expect(readRecord("4000010001")?.open_violations_total).toBe(1);
  });

  it("fails without writing when the city refuses one dataset", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    const cityFetch = createCityFetch({ "wvxf-dwi5": [violation({})] });
    const run = await runPipeline(
      {},
      {
        fetchImpl: async (input, init) =>
          String(input).includes("wz6d-d3jb") ? new Response("Busy", { status: 503 }) : cityFetch(input, init),
      },
    );
    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("HTTP 503") });
    expect(readRecords()).toEqual([]);
  });

  it("dates every row, but writes the counts only where they changed", async () => {
    addBuildings([registered(BBL, HPD_ID), registered("1000010001", "100")]);
    await runPipeline({ "wvxf-dwi5": [violation({})] });
    db.exec(`CREATE TABLE rewritten (bbl TEXT);
             CREATE TRIGGER log_rewritten AFTER UPDATE OF open_violations_total ON building_record
             BEGIN INSERT INTO rewritten VALUES (new.bbl); END`);

    await runPipeline({ "wvxf-dwi5": [violation({}), violation({})] }, { now: "2027-01-01T07:00:00Z" });

    expect(db.prepare("SELECT bbl FROM rewritten").all()).toEqual([{ bbl: BBL }]);
    expect(readRecord(BBL)).toMatchObject({ open_violations_total: 2, violations_checked_at: "2027-01-01" });
    expect(readRecord("1000010001")).toMatchObject({
      open_violations_total: 0,
      violations_checked_at: "2027-01-01",
      complaints_checked_at: "2027-01-01",
      bedbug_checked_at: "2027-01-01",
    });
  });

  it("updates a row when only its bedbug report is new, or only the report's year", async () => {
    addBuildings([registered(BBL, HPD_ID)]);
    const report = (year: number) => bedbugReport({ filling_period_end_date: `${year}-10-31` });
    await runPipeline({});
    await runPipeline({ "wz6d-d3jb": [report(2025)] });
    expect(readRecord(BBL)).toMatchObject({ bedbug_infested_units: 0, bedbug_filing_year: 2025 });
    await runPipeline({ "wz6d-d3jb": [report(2025), report(2026)] });
    expect(readRecord(BBL)).toMatchObject({ bedbug_infested_units: 0, bedbug_filing_year: 2026 });
  });

  it.each([
    ["wvxf-dwi5", violation, "Matched only 1 open violations, but building_record holds 3"],
    ["ygpa-z7cr", heatProblem, "Matched only 1 heat complaints, but building_record holds 3"],
    ["wz6d-d3jb", datedBedbugReport, "Matched only 1 buildings with a bedbug report, but building_record holds 3"],
  ] as const)("keeps the old rows when %s suddenly holds less than half", async (datasetId, cityRow, errorMessage) => {
    const buildings = ["100", "101", "102"].map((id) => registered(`1000010${id}`, id));
    addBuildings(buildings);
    const rows = buildings.map(({ bbl, hpd_building_id: id }) =>
      cityRow({ bbl, [datasetId === "wvxf-dwi5" ? "buildingid" : "building_id"]: String(id) }),
    );
    await runPipeline({ [datasetId]: rows });
    const before = readRecords();

    const run = await runPipeline({ [datasetId]: rows.slice(0, 1) }, { now: "2027-01-01T07:00:00Z" });

    expect(run).toMatchObject({ status: "failed", errorMessage });
    expect(readRecords()).toEqual(before);
  });

  it("fails when there are no buildings", async () => {
    expect(await runPipeline({})).toMatchObject({ status: "failed", errorMessage: "The buildings table is empty" });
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

  it("finds a building that has no HPD building ID by its BBL", async () => {
    addBuildings([{ bbl: BBL, hpd_building_id: null, hpd_registration_id: "R1" }]);
    await runPipeline({ "wvxf-dwi5": [violation({})] });
    expect(readRecord(BBL)?.open_violations_total).toBe(1);
  });

  it("writes nothing in a dry run", async () => {
    addBuildings([registered(BBL, HPD_ID), unregistered("5000010001")]);
    // A real run would delete this row, because the manager has no building.
    db.exec("INSERT INTO entity_violation_rates (entity_id, computed_at) VALUES ('manager', '2026-12-01')");
    const run = await runPipeline({ "wvxf-dwi5": [violation({})] }, { dryRun: true });
    expect(run).toMatchObject({ status: "dry_run", recordsFetched: 1 + ROWS_OF_OTHERS, recordsUpserted: 2 });
    expect(readRecords()).toEqual([]);
    expect(db.prepare("SELECT entity_id FROM entity_violation_rates").all()).toHaveLength(1);
  });

  it("covers every building in one run, across several writes", async () => {
    // One more than one write holds.
    const bbls = Array.from({ length: 4001 }, (_, i) => String(1000010001 + i));
    addBuildings(bbls.map(unregistered));
    const run = await runPipeline({});
    expect(run?.recordsUpserted).toBe(4001);
    expect(readRecords().map((record) => record.bbl)).toEqual(bbls);
  });
});
