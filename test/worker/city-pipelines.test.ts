import { readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error The importer is plain JavaScript without type declarations.
import * as importer from "../../scripts/ingest/ingest_enrichment.mjs";
// @ts-expect-error The importer is plain JavaScript without type declarations.
import { buildInsertSql } from "../../scripts/ingest/sql-helpers.mjs";
import type { IngestionRunItem } from "../../src/shared/types";
import { runPipelineById } from "../../src/worker/ingest/runner";
import { createPdf } from "./create-pdf";
import { type CityRow, createFakeCityFetch } from "./fake-city-data";
import { createMigratedDb, createSqliteD1Adapter } from "./sqlite-d1";

const NOW_MS = Date.parse("2026-12-31T07:00:00Z");

let db: DatabaseSync;

beforeEach(() => {
  db = createMigratedDb();
});

afterEach(() => {
  db.close();
});

async function runPipeline(pipelineId: string, fetchImpl: typeof fetch): Promise<IngestionRunItem> {
  const run = await runPipelineById(createSqliteD1Adapter(db), pipelineId, {
    trigger: "manual",
    fetchImpl,
    nowMs: NOW_MS,
  });
  if (!run) throw new Error(`No pipeline ${pipelineId}`);
  return run;
}

function loadImporterRow(table: string, row: Record<string, unknown>) {
  db.exec(buildInsertSql(table, Object.keys(row), row));
}

describe("ACRIS recent deeds", () => {
  beforeEach(() => {
    // One building in each of blocks 1 to 5000. The other required columns do not matter here.
    db.exec(`
      WITH RECURSIVE blocks(block) AS (SELECT 1 UNION ALL SELECT block + 1 FROM blocks WHERE block < 5000)
      INSERT INTO buildings (
        bbl, borough, address, latitude, longitude, lat_bucket, lon_bucket, units_res, units_total, retrieved_on
      )
      SELECT printf('1%05d0001', block), 'Manhattan', 'Address', 40.7, -74, 0, 0, 3, 3, '2026-12-31' FROM blocks
    `);
  });

  /** Deeds that the city recorded on one day. The first is for the building in block 1, the next for block 2, and so on. */
  function deedsOf(day: string, count: number) {
    const documentIds = Array.from({ length: count }, (_, index) => `D${String(index + 1).padStart(6, "0")}`);
    return {
      deeds: documentIds.map((id) => ({
        document_id: id,
        doc_type: "DEED",
        recorded_datetime: `${day}T00:00:00.000`,
        good_through_date: "2026-11-30T00:00:00.000",
      })),
      lots: documentIds.map((id, index) => ({
        document_id: id,
        borough: "1",
        block: String(index + 1),
        lot: "1",
      })),
    };
  }

  const fetchDeeds = (...days: Array<{ deeds: CityRow[]; lots: CityRow[] }>) =>
    createFakeCityFetch({
      "bnx9-e6tj": days.flatMap(({ deeds }) => deeds),
      "8h5j-fqxa": days.flatMap(({ lots }) => lots),
    });

  const countLotsWithDeed = () =>
    db.prepare("SELECT COUNT(*) AS lots FROM building_attributes_and_freshness WHERE new_deed_flag = 1").get()?.lots;

  it("reads every deed of a day that has more deeds than one request returns", async () => {
    const run = await runPipeline("acris-recent-deeds", fetchDeeds(deedsOf("2026-11-30", 450)));

    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 450 });
    expect(countLotsWithDeed()).toBe(450);
  });

  it("starts the next run after the last deed that it read, on the same day", async () => {
    await runPipeline("acris-recent-deeds", fetchDeeds(deedsOf("2026-11-30", 3)));
    const run = await runPipeline("acris-recent-deeds", fetchDeeds(deedsOf("2026-11-30", 5)));

    expect(run.recordsUpserted).toBe(2);
    expect(countLotsWithDeed()).toBe(5);
  });

  it("stops after 4,800 deeds, and reads the rest in the next run", async () => {
    const cityFetch = fetchDeeds(deedsOf("2026-11-30", 4_801));

    const firstRun = await runPipeline("acris-recent-deeds", cityFetch);
    const secondRun = await runPipeline("acris-recent-deeds", cityFetch);

    expect([firstRun.recordsUpserted, secondRun.recordsUpserted]).toEqual([4_800, 1]);
  });

  it("ignores the cursor of the version that skipped deeds", async () => {
    db.exec(`
      UPDATE ingestion_pipelines SET cursor_json = '{"sinceTimestamp":"2026-11-30T00:00:00.000"}'
      WHERE pipeline_id = 'acris-recent-deeds'
    `);

    await runPipeline("acris-recent-deeds", fetchDeeds(deedsOf("2026-11-30", 3)));

    expect(countLotsWithDeed()).toBe(3);
  });

  it("keeps a stored deed that is newer than the city's", async () => {
    loadImporterRow("building_attributes_and_freshness", {
      bbl: "1000010001",
      last_deed_date: "2026-11-25",
      deed_document_id: "NEWER",
      retrieved_on: "2026-12-30",
    });

    await runPipeline("acris-recent-deeds", fetchDeeds(deedsOf("2026-11-20", 1)));

    expect(db.prepare("SELECT last_deed_date, deed_document_id FROM building_attributes_and_freshness").all()).toEqual([
      { last_deed_date: "2026-11-25", deed_document_id: "NEWER" },
    ]);
  });

  it("reads a deed that the city publishes a month late", async () => {
    await runPipeline("acris-recent-deeds", fetchDeeds(deedsOf("2026-11-30", 2)));
    const { deeds, lots } = deedsOf("2026-11-03", 3);
    const lateDeed = { ...deeds[2], good_through_date: "2026-12-31T00:00:00.000" };

    const run = await runPipeline("acris-recent-deeds", fetchDeeds({ deeds: [lateDeed as CityRow], lots }));

    expect(run.recordsUpserted).toBe(1);
  });

  it("does not call a deed new when the city only corrected an old one", async () => {
    await runPipeline("acris-recent-deeds", fetchDeeds(deedsOf("1966-09-07", 1)));

    expect(countLotsWithDeed()).toBe(0);
  });

  it("leaves out a lot that has no building in our tables", async () => {
    const { deeds, lots } = deedsOf("2026-11-30", 1);

    const run = await runPipeline("acris-recent-deeds", fetchDeeds({ deeds, lots: [{ ...lots[0], lot: "1234" }] }));

    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 0, recordsSkipped: 1 });
    expect(countLotsWithDeed()).toBe(0);
  });

  it("fails when the city may have left out lots", async () => {
    const day = deedsOf("2026-11-30", 1);
    const lots = Array.from({ length: 5_000 }, (_, index) => ({ ...day.lots[0], lot: String(index + 1) }));

    const run = await runPipeline("acris-recent-deeds", fetchDeeds({ deeds: day.deeds, lots }));

    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("5000 lots") });
  });
});

describe("Housing Connect lotteries", () => {
  const cityLottery = (id: string, endDate: string): CityRow => ({
    lottery_id: id,
    lottery_name: `Lottery ${id}`,
    lottery_status: "Active",
    lottery_end_date: `${endDate}T00:00:00.000`,
    unit_count: "40",
    unit_distribution_studio: "15",
  });

  const importedLottery = (id: string, endDate: string, building: Record<string, string> = {}) => {
    const row = importer.transformAffordableRow(
      {
        recordType: "open-lottery",
        lottery_id: id,
        lottery_name: `Lottery ${id}`,
        lottery_end_date: endDate,
        house_number: "110",
        street_name: "MAIDEN LANE",
        bbl: "1000390012",
        unit_count: "20",
        ...building,
      },
      { referenceDate: "2026-12-01" },
    );
    if (!row) throw new Error(`Lottery ${id} is not open`);
    return row;
  };

  const selectOpenLotteries = () =>
    db.prepare("SELECT pathway_id FROM affordable_pathways WHERE open_now = 1 ORDER BY pathway_id").all();

  it("finds the open lotteries behind more than 250 that have ended", async () => {
    const ended = Array.from({ length: 1_100 }, (_, index) => cityLottery(String(index + 1), "2026-12-30"));
    const open = [cityLottery("7717", "2026-12-31"), cityLottery("7762", "2027-01-28")];

    const run = await runPipeline(
      "housing-connect-lotteries",
      createFakeCityFetch({ "vy5i-a666": [...ended, ...open] }),
    );

    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 2 });
    expect(selectOpenLotteries()).toEqual([{ pathway_id: "hc:7717" }, { pathway_id: "hc:7762" }]);
  });

  it("updates the importer's row for a lottery, and keeps the address and BBL that only the importer has", async () => {
    loadImporterRow("affordable_pathways", importedLottery("7762", "2027-01-28"));

    await runPipeline(
      "housing-connect-lotteries",
      createFakeCityFetch({ "vy5i-a666": [cityLottery("7762", "2027-01-28")] }),
    );

    expect(
      db
        .prepare("SELECT pathway_id, bbl, address_raw, studio_units, total_affordable_units FROM affordable_pathways")
        .all(),
    ).toEqual([
      {
        pathway_id: "hc:7762",
        bbl: "1000390012",
        address_raw: "110 MAIDEN LANE",
        studio_units: 15,
        total_affordable_units: 40,
      },
    ]);
  });

  it("closes a lottery that has ended, and a row that has the importer's old ID, but no other kind of row", async () => {
    loadImporterRow("affordable_pathways", importedLottery("7700", "2026-12-02"));
    loadImporterRow("affordable_pathways", {
      ...importedLottery("7762", "2027-01-28"),
      pathway_id: "lot_920bdd431030",
    });
    loadImporterRow("affordable_pathways", {
      pathway_id: "hdc_1",
      pathway_kind: "nychdc-rerental",
      open_now: 1,
      retrieved_on: "2026-12-30",
    });

    await runPipeline(
      "housing-connect-lotteries",
      createFakeCityFetch({ "vy5i-a666": [cityLottery("7700", "2026-12-02"), cityLottery("7762", "2027-01-28")] }),
    );

    expect(selectOpenLotteries()).toEqual([{ pathway_id: "hc:7762" }, { pathway_id: "hdc_1" }]);
  });

  it("fails on an empty list while a stored lottery has not ended, and leaves that one open", async () => {
    loadImporterRow("affordable_pathways", importedLottery("7762", "2027-01-28"));

    const run = await runPipeline("housing-connect-lotteries", createFakeCityFetch({}));

    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("hc:7762 has not ended") });
    expect(selectOpenLotteries()).toEqual([{ pathway_id: "hc:7762" }]);
  });

  it("takes a missing borough from the community board, and stores no ZIP when there are several", async () => {
    const lottery = { ...cityLottery("7717", "2027-01-12"), community_board: "208", postcode: "Multiple" };

    await runPipeline("housing-connect-lotteries", createFakeCityFetch({ "vy5i-a666": [lottery] }));

    expect(db.prepare("SELECT borough, zip FROM affordable_pathways").all()).toEqual([{ borough: "Bronx", zip: null }]);
  });

  it("stores the point, dates and shares of a lottery, and an address only when it has one building", async () => {
    const details = {
      lottery_start_date: "2026-11-13T00:00:00.000",
      latitude: "40.88",
      longitude: "-73.89",
      lottery_community_board_percent: "20",
    };
    const building = (lottery_id: string, house_number: string) => ({
      lottery_id,
      house_number,
      street_name: "Maiden Lane",
      address_bbl: "1000390012",
    });

    await runPipeline(
      "housing-connect-lotteries",
      createFakeCityFetch({
        "vy5i-a666": [
          { ...cityLottery("7717", "2027-01-12"), ...details, community_board: "208" },
          cityLottery("7762", "2027-01-28"),
        ],
        "nibs-na6y": [building("7717", "1"), building("7717", "3"), building("7762", "110")],
      }),
    );

    const rows = db
      .prepare(`SELECT bbl, address_raw, lottery_start_date, community_board, source_latitude, lottery_shares_json
        FROM affordable_pathways ORDER BY pathway_id`)
      .all();
    expect(rows).toMatchObject([
      {
        bbl: null,
        address_raw: null,
        lottery_start_date: "2026-11-13",
        community_board: "208",
        source_latitude: 40.88,
        lottery_shares_json: expect.stringContaining('"communityBoard":20'),
      },
      { bbl: "1000390012", address_raw: "110 MAIDEN LANE" },
    ]);
  });

  it("updates the lotteries while their addresses cannot be read, and drops an address once a building is added", async () => {
    const lotteries = { "vy5i-a666": [cityLottery("7762", "2027-01-28")] };
    const building = { lottery_id: "7762", house_number: "110", street_name: "Maiden Lane", address_bbl: "1000390012" };
    const storedAddress = () => db.prepare("SELECT address_raw FROM affordable_pathways").get()?.address_raw;
    await runPipeline("housing-connect-lotteries", createFakeCityFetch({ ...lotteries, "nibs-na6y": [building] }));

    const cityFetch = createFakeCityFetch(lotteries);
    const run = await runPipeline("housing-connect-lotteries", async (input, init) =>
      String(input).includes("nibs-na6y") ? new Response("Down", { status: 503 }) : cityFetch(input, init),
    );
    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 1 });
    expect(run.meta?.summary).toContain("Could not read their addresses");
    expect(storedAddress()).toBe("110 MAIDEN LANE");

    await runPipeline(
      "housing-connect-lotteries",
      createFakeCityFetch({ ...lotteries, "nibs-na6y": [building, { ...building, house_number: "112" }] }),
    );
    expect(storedAddress()).toBeNull();
  });

  it("gives a lottery with two buildings one importer row, with their units added up", () => {
    const lotteries = importer.mergeLotteryBuildings([
      importedLottery("7749", "2026-12-18"),
      importedLottery("7749", "2026-12-18", { bbl: "2025040016", house_number: "942" }),
      importedLottery("7762", "2027-01-28"),
    ]);

    expect(lotteries).toMatchObject([
      { pathway_id: "hc:7749", bbl: null, address_raw: null, total_affordable_units: 40 },
      { pathway_id: "hc:7762", bbl: "1000390012", address_raw: "110 MAIDEN LANE", total_affordable_units: 20 },
    ]);
  });
});

describe("NYCHDC re-rentals", () => {
  const VACANCIES = "Immediate Vacancies";
  const WAITING_LIST = "Replenish Waiting List";

  const rerental = (nid: string, notice = `/${nid}.pdf`) => ({
    nid,
    title: `Building ${nid}`,
    address: "1164 RIVER AVENUE, NEW YORK, 10452",
    borough: "Bronx",
    pdf: notice,
  });

  /** Serves one page with these re-rentals, and a PDF for each path in `notices`. */
  const fetchRerentals =
    (listed: Array<ReturnType<typeof rerental>>, notices: Record<string, string>): typeof fetch =>
    async (input) => {
      const { pathname } = new URL(input instanceof Request ? input.url : input);
      if (pathname === "/api/re-rentals") {
        return Response.json({ json: listed, pagination: { "page-count": 1, "total-results": listed.length } });
      }
      const notice = notices[pathname];
      return notice === undefined ? new Response("Not found", { status: 404 }) : new Response(createPdf(notice));
    };

  const storedOpenings = () =>
    db.prepare("SELECT project_name, open_now, waiting_list FROM affordable_pathways ORDER BY project_name").all();

  it("reads the re-rentals of every page", async () => {
    // The recipe recorded these three pages on 2026-12-31.
    const run = await runPipeline("nychdc-rerentals", async (input) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname !== "/api/re-rentals") return new Response(createPdf(VACANCIES));
      const page = url.searchParams.get("current-page") ?? "1";
      return new Response(readFileSync(`recipes/nychdc-rerentals/fixtures/re-rentals-page${page}.json`));
    });

    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 27 });
    expect(
      db.prepare("SELECT project_name, borough, zip, open_now FROM affordable_pathways WHERE zip = '10452'").all(),
    ).toEqual([{ project_name: "River Crest Apartments", borough: "Bronx", zip: "10452", open_now: 1 }]);
  });

  it("reads in the notice whether homes are vacant or only a waiting list is open", async () => {
    await runPipeline(
      "nychdc-rerentals",
      fetchRerentals([rerental("1"), rerental("2"), rerental("3")], {
        "/1.pdf": VACANCIES,
        "/2.pdf": `${WAITING_LIST}. Applicants will hear from us as vacancies occur.`,
        "/3.pdf": `${VACANCIES} & ${WAITING_LIST}`,
      }),
    );

    expect(storedOpenings()).toEqual([
      { project_name: "Building 1", open_now: 1, waiting_list: 0 },
      { project_name: "Building 2", open_now: 0, waiting_list: 1 },
      { project_name: "Building 3", open_now: 1, waiting_list: 1 },
    ]);
  });

  it("stores the homes of a notice, and reads a notice again that was stored without them", async () => {
    const listed = { ...rerental("1"), rent_range: "$1,000", bedrooms_copy: "Studio", age_restriction_copy: "62+" };
    const withTable = `${VACANCIES} listed in the table below 60% AREA 1 Bedroom $1,800 1 Person $65,418 - $71,280`;
    const storedFacts = () =>
      db.prepare("SELECT homes_json, rent_min, bed_sizes, income_max, min_age FROM affordable_pathways").get();

    const firstRun = await runPipeline("nychdc-rerentals", fetchRerentals([listed], { "/1.pdf": VACANCIES }));
    expect(firstRun.meta?.summary).toContain("Found no list of homes in: Building 1");
    expect(storedFacts()).toEqual({
      homes_json: null,
      rent_min: 1000,
      bed_sizes: "|0|",
      income_max: null,
      min_age: 62,
    });

    await runPipeline("nychdc-rerentals", fetchRerentals([listed], { "/1.pdf": withTable }));
    expect(storedFacts()).toMatchObject({ rent_min: 1800, bed_sizes: "|1|", income_max: 71_280, min_age: 62 });
    expect(JSON.parse(String(storedFacts()?.homes_json))).toMatchObject([{ beds: [1], amiPercent: 60 }]);

    // Nothing of the old notice may stay with a new one, or people would be told its limits.
    const replaced = { ...listed, pdf: "/new.pdf", age_restriction_copy: "" };
    await runPipeline("nychdc-rerentals", fetchRerentals([replaced], { "/new.pdf": VACANCIES }));
    expect(storedFacts()).toEqual({
      homes_json: null,
      rent_min: 1000,
      bed_sizes: "|0|",
      income_max: null,
      min_age: null,
    });
  });

  it("closes a re-rental that left the list, and opens it when it comes back with the same notice", async () => {
    const notices = { "/1.pdf": VACANCIES, "/2.pdf": `${VACANCIES} & ${WAITING_LIST}` };
    await runPipeline("nychdc-rerentals", fetchRerentals([rerental("1"), rerental("2")], notices));

    await runPipeline("nychdc-rerentals", fetchRerentals([rerental("1")], notices));
    expect(storedOpenings()).toEqual([
      { project_name: "Building 1", open_now: 1, waiting_list: 0 },
      { project_name: "Building 2", open_now: 0, waiting_list: 0 },
    ]);

    await runPipeline("nychdc-rerentals", fetchRerentals([rerental("1"), rerental("2")], notices));
    expect(storedOpenings()).toContainEqual({ project_name: "Building 2", open_now: 1, waiting_list: 1 });
  });

  it("closes nothing in a dry run", async () => {
    const notices = { "/1.pdf": VACANCIES, "/2.pdf": VACANCIES };
    await runPipeline("nychdc-rerentals", fetchRerentals([rerental("1"), rerental("2")], notices));

    await runPipelineById(createSqliteD1Adapter(db), "nychdc-rerentals", {
      trigger: "manual",
      dryRun: true,
      fetchImpl: fetchRerentals([rerental("1")], notices),
      nowMs: NOW_MS,
    });

    expect(storedOpenings()).toContainEqual({ project_name: "Building 2", open_now: 1, waiting_list: 0 });
  });

  it.each([
    ["cannot be downloaded", {}],
    [
      "offers neither homes nor a waiting list",
      { "/2.pdf": "As units become available, applicants on the waiting list hear of vacancies" },
    ],
  ])("adds no row while the notice %s, and says so", async (_case, notices) => {
    const run = await runPipeline(
      "nychdc-rerentals",
      fetchRerentals([rerental("1"), rerental("2")], { "/1.pdf": VACANCIES, ...notices }),
    );

    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 1, recordsSkipped: 1 });
    expect(run.meta?.summary).toContain("Could not tell what 1 offer: Building 2");
    expect(storedOpenings()).toEqual([{ project_name: "Building 1", open_now: 1, waiting_list: 0 }]);
  });

  it("keeps a listed re-rental as it is while its new notice cannot be read", async () => {
    await runPipeline("nychdc-rerentals", fetchRerentals([rerental("1")], { "/1.pdf": VACANCIES }));
    const changed = [rerental("1", "/new.pdf")];

    await runPipeline("nychdc-rerentals", fetchRerentals(changed, {}));
    expect(storedOpenings()).toEqual([{ project_name: "Building 1", open_now: 1, waiting_list: 0 }]);

    await runPipeline("nychdc-rerentals", fetchRerentals(changed, { "/new.pdf": WAITING_LIST }));
    expect(storedOpenings()).toEqual([{ project_name: "Building 1", open_now: 0, waiting_list: 1 }]);
  });

  it("updates the importer's row, and keeps what the importer read in the same notice", async () => {
    const importedRerental = importer.transformNychdcRerental({
      listingKey: "nychdc-rerentals:8875",
      displayName: "River Rock",
      openNow: false,
      waitingList: true,
      applyUrl: "https://www.example.com/apply",
      pdfUrl: "https://www.nychdc.com/8875.pdf",
    });
    loadImporterRow("affordable_pathways", importedRerental);

    // The notice cannot be downloaded, so the run succeeds only when it does not ask for it.
    const run = await runPipeline("nychdc-rerentals", fetchRerentals([rerental("8875")], {}));

    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 1 });
    expect(
      db
        .prepare("SELECT pathway_id, project_name, zip, open_now, waiting_list, lottery_url FROM affordable_pathways")
        .all(),
    ).toEqual([
      {
        pathway_id: importedRerental.pathway_id,
        project_name: "River Rock",
        zip: "10452",
        open_now: 0,
        waiting_list: 1,
        lottery_url: "https://www.example.com/apply",
      },
    ]);
  });

  it.each([
    ["an empty list", { json: [], pagination: { "page-count": 0 } }, "No re-rentals on page 1"],
    ["no list", { properties: [] }, "No re-rentals on page 1"],
    ["no page count", { json: [{ nid: "1" }] }, "No page count"],
    [
      "fewer re-rentals than it says",
      { json: [rerental("1")], pagination: { "page-count": 1, "total-results": 2 } },
      "Read 1 different re-rentals, but NYCHDC says that there are 2",
    ],
    [
      "one re-rental twice in place of another",
      { json: [rerental("1"), rerental("1")], pagination: { "page-count": 1, "total-results": 2 } },
      "Read 1 different re-rentals, but NYCHDC says that there are 2",
    ],
    ["no total", { json: [rerental("1")], pagination: { "page-count": 1 } }, "No total"],
    ["one without an ID", { json: [{}], pagination: { "page-count": 1, "total-results": 1 } }, "without an ID"],
  ])("fails and closes nothing when the site sends %s", async (_case, payload, message) => {
    await runPipeline("nychdc-rerentals", fetchRerentals([rerental("7")], { "/7.pdf": VACANCIES }));

    const run = await runPipeline("nychdc-rerentals", async () => Response.json(payload));

    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining(message) });
    expect(storedOpenings()).toEqual([{ project_name: "Building 7", open_now: 1, waiting_list: 0 }]);
  });
});
