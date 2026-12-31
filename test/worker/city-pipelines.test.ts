import { readFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error The importer is plain JavaScript without type declarations.
import * as importer from "../../scripts/ingest/ingest_enrichment.mjs";
// @ts-expect-error The importer is plain JavaScript without type declarations.
import { buildInsertSql } from "../../scripts/ingest/sql-helpers.mjs";
import type { IngestionRunItem } from "../../src/shared/types";
import { runPipelineById } from "../../src/worker/ingest/runner";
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
  /** Serves the three pages that the recipe recorded on 2026-12-31. */
  const fetchRecordedPages: typeof fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname !== "/api/re-rentals") return new Response("Not found", { status: 404 });
    const page = url.searchParams.get("current-page") ?? "1";
    return new Response(readFileSync(`recipes/nychdc-rerentals/fixtures/re-rentals-page${page}.json`));
  };

  it("reads the re-rentals of every page", async () => {
    const run = await runPipeline("nychdc-rerentals", fetchRecordedPages);

    expect(run).toMatchObject({ status: "succeeded", recordsUpserted: 27 });
    expect(
      db.prepare("SELECT project_name, borough, zip, open_now FROM affordable_pathways WHERE zip = '10452'").all(),
    ).toEqual([{ project_name: "River Crest Apartments", borough: "Bronx", zip: "10452", open_now: 1 }]);
  });

  it("updates the importer's row, and keeps what the importer read in the notice", async () => {
    const importedRerental = importer.transformNychdcRerental({
      listingKey: "nychdc-rerentals:8875",
      displayName: "River Rock",
      openNow: false,
      waitingList: true,
      applyUrl: "https://www.example.com/apply",
      pdfUrl: "https://www.nychdc.com/old-notice.pdf",
    });
    loadImporterRow("affordable_pathways", importedRerental);

    await runPipeline("nychdc-rerentals", fetchRecordedPages);

    expect(db.prepare("SELECT COUNT(*) AS total FROM affordable_pathways").get()).toEqual({ total: 27 });
    expect(
      db
        .prepare(
          "SELECT project_name, open_now, waiting_list, lottery_url, notice_pdf_url FROM affordable_pathways WHERE pathway_id = ?",
        )
        .get(importedRerental.pathway_id),
    ).toEqual({
      project_name: "River Rock",
      open_now: 0,
      waiting_list: 1,
      lottery_url: "https://www.example.com/apply",
      notice_pdf_url: expect.stringContaining("RIVER%20ROCK%20APARTMENTS"),
    });
  });

  it("fails when the site does not say how many pages there are", async () => {
    const run = await runPipeline("nychdc-rerentals", async () => Response.json({ json: [{ nid: "1" }] }));

    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("No page count") });
  });

  it.each([
    ["an empty list", { json: [], pagination: { "page-count": 0 } }],
    ["no list", { properties: [] }],
  ])("fails when the site sends %s", async (_case, payload) => {
    const run = await runPipeline("nychdc-rerentals", async () => Response.json(payload));

    expect(run).toMatchObject({ status: "failed", errorMessage: expect.stringContaining("No re-rentals on page 1") });
  });
});
