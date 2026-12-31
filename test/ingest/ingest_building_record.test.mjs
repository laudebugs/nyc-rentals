import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aggregateBuildingRecords,
  composeBblFromParts,
  computeManagerViolationRates,
  fetchRecordInputs,
  isHeatOrHotWaterComplaint,
  parseCliArgs,
} from "../../scripts/ingest/ingest_building_record.mjs";
import { fetchSocrataBatches } from "../../scripts/ingest/socrata.mjs";

/** Some of the columns that each dataset published on 2026-12-31. */
const PUBLISHED_COLUMNS = {
  "wvxf-dwi5": "violationid buildingid boroid boro block lot class inspectiondate violationstatus bin bbl",
  "ygpa-z7cr": "received_date complaint_id building_id borough block lot major_category minor_category bin bbl",
  "wz6d-d3jb":
    "building_id borough infested_dwelling_unit_count filing_date filing_period_start_date filling_period_end_date bin bbl",
};

/** Answers as the city's server does: one row, or an error that names a column it does not have. */
async function answerLikeSocrata(rawUrl) {
  const url = new URL(rawUrl);
  const datasetId = url.pathname.match(/resource\/(.+)\.json/)[1];
  const published = PUBLISHED_COLUMNS[datasetId].split(" ");
  const unknown = url.searchParams
    .get("$select")
    .split(",")
    .find((column) => column !== ":id" && !published.includes(column));
  if (unknown) return new Response(`No such column: ${unknown}`, { status: 400 });
  return Response.json([{ datasetId }]);
}

describe("building record download", () => {
  afterEach(() => vi.useRealTimers());

  it("dates a download with the day it runs in New York, unless a date is given", () => {
    vi.useFakeTimers({ now: new Date("2027-02-02T03:00:00Z") });
    expect(parseCliArgs(["--fetch"]).checkedAt).toBe("2027-02-01");
    expect(parseCliArgs(["--fetch", "--checked-at", "2027-01-15"]).checkedAt).toBe("2027-01-15");
  });

  it("keeps the date of the research files when it does not download", () => {
    expect(parseCliArgs([]).checkedAt).toBe("2026-12-31");
  });

  it("asks each dataset only for columns that the city publishes", async () => {
    const inputs = await fetchRecordInputs("2026-12-31", { fetchImpl: answerLikeSocrata });
    expect(inputs).toEqual({
      violations: [{ datasetId: "wvxf-dwi5" }],
      complaints: [{ datasetId: "ygpa-z7cr" }],
      bedbugs: [{ datasetId: "wz6d-d3jb" }],
    });
  });

  it("names the missing column when the city renames one", async () => {
    const download = fetchSocrataBatches(
      "https://data.cityofnewyork.us/resource/wz6d-d3jb.json",
      { $select: "building_id,old_name" },
      { fetchImpl: answerLikeSocrata },
    );
    await expect(download).rejects.toThrow(/HTTP 400.*No such column: old_name/);
  });
});

describe("building record aggregation edge cases", () => {
  it("stores 0 with checked_at dates for registered buildings with no violations or complaints", () => {
    const buildings = [{ bbl: "1000050010", hpd_registration_id: "12345", hpd_building_id: "99001", units_res: 40 }];
    const records = aggregateBuildingRecords(buildings, {
      violations: [],
      complaints: [],
      bedbugs: [],
      checkedAt: "2026-12-31",
    });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      bbl: "1000050010",
      hpd_registered: 1,
      open_violations_total: 0,
      open_violations_a: 0,
      open_violations_b: 0,
      open_violations_c: 0,
      heat_complaints_12m: 0,
      bedbug_infested_units: null,
      bedbug_filing_year: null,
      violations_checked_at: "2026-12-31",
      complaints_checked_at: "2026-12-31",
      bedbug_checked_at: "2026-12-31",
    });
  });

  it("stores null counts for buildings outside the HPD register so screens say no record, never none", () => {
    const buildings = [{ bbl: "3001000001", hpd_registration_id: null, hpd_building_id: null, units_res: 6 }];
    const records = aggregateBuildingRecords(buildings, {
      violations: [{ violationid: "V1", bbl: "3001000001", class: "C", violationstatus: "Open" }],
      complaints: [
        { complaint_id: "C1", bbl: "3001000001", major_category: "HEAT/HOT WATER", received_date: "2026-11-01" },
      ],
      bedbugs: [{ bbl: "3001000001", infested_dwelling_unit_count: 2, filling_period_end_date: "2025-11-01" }],
      checkedAt: "2026-12-31",
    });
    expect(records[0]).toMatchObject({
      bbl: "3001000001",
      hpd_registered: 0,
      open_violations_total: null,
      open_violations_a: null,
      open_violations_b: null,
      open_violations_c: null,
      heat_complaints_12m: null,
      bedbug_infested_units: null,
      bedbug_filing_year: null,
    });
  });

  it("counts violations once when found by both HPD building ID and borough/block/lot, and falls back to lot when ID misses", () => {
    const buildings = [{ bbl: "1001230045", hpd_registration_id: "R1", hpd_building_id: "55001", units_res: 20 }];
    const records = aggregateBuildingRecords(buildings, {
      violations: [
        // Matches via HPD building ID
        { violationid: "V-DUP", buildingid: "55001", boroid: "1", block: "123", lot: "45", class: "C" },
        // Same violation ID arriving via lot only -> must be counted once
        { violationid: "V-DUP", buildingid: "99999", boroid: "1", block: "123", lot: "45", class: "C" },
        // Unknown building ID -> falls back to borough/block/lot
        { violationid: "V-LOT", buildingid: "88888", boroid: "1", block: "123", lot: "45", class: "B" },
        // Closed violation -> ignored
        { violationid: "V-CLOSED", buildingid: "55001", class: "A", violationstatus: "Close" },
      ],
      checkedAt: "2026-12-31",
    });
    expect(records[0].open_violations_total).toBe(2);
    expect(records[0].open_violations_c).toBe(1);
    expect(records[0].open_violations_b).toBe(1);
    expect(records[0].open_violations_a).toBe(0);
  });

  it("filters heat/hot-water complaints to trailing 12 months and excludes undated or non-heat complaints", () => {
    expect(isHeatOrHotWaterComplaint({ major_category: "HEAT/HOT WATER" })).toBe(true);
    expect(isHeatOrHotWaterComplaint({ major_category: "PLUMBING", minor_category: "LEAK" })).toBe(false);

    const buildings = [{ bbl: "2001000010", hpd_registration_id: "R2", hpd_building_id: "77001", units_res: 30 }];
    const records = aggregateBuildingRecords(buildings, {
      complaints: [
        { complaint_id: "H1", building_id: "77001", major_category: "HEAT/HOT WATER", received_date: "2026-11-15" },
        { complaint_id: "H1", building_id: "77001", major_category: "HEAT/HOT WATER", received_date: "2026-11-15" },
        { complaint_id: "H-OLD", building_id: "77001", major_category: "HEAT/HOT WATER", received_date: "2025-06-01" },
        { complaint_id: "H-NODATE", building_id: "77001", major_category: "HEAT/HOT WATER", received_date: null },
        { complaint_id: "P1", building_id: "77001", major_category: "PAINT/PLASTER", received_date: "2026-10-01" },
      ],
      checkedAt: "2026-12-31",
    });
    expect(records[0].heat_complaints_12m).toBe(1);
  });

  it("keeps bedbug_filing_year from an earlier year and picks the newest filing when multiple exist", () => {
    const buildings = [{ bbl: "4002000005", hpd_registration_id: "R3", hpd_building_id: "88001", units_res: 50 }];
    const records = aggregateBuildingRecords(buildings, {
      bedbugs: [
        { building_id: "88001", infested_dwelling_unit_count: "3", filling_period_end_date: "2023-11-01" },
        { building_id: "88001", infested_dwelling_unit_count: "1", filling_period_end_date: "2024-11-01" },
      ],
      checkedAt: "2026-12-31",
    });
    expect(records[0].bedbug_infested_units).toBe(1);
    expect(records[0].bedbug_filing_year).toBe(2024);
  });

  it("computes managing-agent open violations per 100 units using registered buildings only", () => {
    const buildingsByBbl = new Map([
      ["1000010001", { bbl: "1000010001", units_res: 50 }],
      ["1000010002", { bbl: "1000010002", units_res: 50 }],
      ["1000010003", { bbl: "1000010003", units_res: 100 }], // unregistered -> must be excluded
    ]);
    const recordsByBbl = new Map([
      ["1000010001", { bbl: "1000010001", hpd_registered: 1, open_violations_total: 10, open_violations_c: 2 }],
      ["1000010002", { bbl: "1000010002", hpd_registered: 1, open_violations_total: 5, open_violations_c: 1 }],
      ["1000010003", { bbl: "1000010003", hpd_registered: 0, open_violations_total: null, open_violations_c: null }],
    ]);
    const links = [
      { bbl: "1000010001", entity_id: "ent_mgr1", role: "Agent" },
      { bbl: "1000010002", entity_id: "ent_mgr1", role: "Agent" },
      { bbl: "1000010003", entity_id: "ent_mgr1", role: "Agent" },
      { bbl: "1000010001", entity_id: "ent_owner1", role: "Owner" },
    ];
    const rates = computeManagerViolationRates(links, buildingsByBbl, recordsByBbl, "2026-12-31");
    expect(rates).toHaveLength(1);
    expect(rates[0]).toEqual({
      entity_id: "ent_mgr1",
      registered_buildings_count: 2,
      registered_units_count: 100,
      open_violations_total: 15,
      open_violations_c: 3,
      open_violations_per_100_units: 15,
      computed_at: "2026-12-31",
    });
  });

  it.each([
    ["1", "123", "45", "1001230045"],
    ["QUEENS", "50", "7", "4000500007"],
    ["INVALID", "50", "7", null],
  ])("composes 10-digit BBL for (%s, %s, %s) -> %s", (boro, block, lot, expected) => {
    expect(composeBblFromParts(boro, block, lot)).toBe(expected);
  });

  it("starts each page after the last row of the page before, and throws rather than cut the rows short", async () => {
    const ids = ["row-a", "row-b", "row-c"];
    const seenUrls = [];
    const answerPage = async (rawUrl) => {
      const url = new URL(rawUrl);
      seenUrls.push(url);
      const lastRowId = url.searchParams.get("$where").match(/:id > '(.+)'/)?.[1] ?? "";
      const rows = ids.filter((id) => id > lastRowId).map((id) => ({ ":id": id }));
      return Response.json(rows.slice(0, Number(url.searchParams.get("$limit"))));
    };
    const endpoint = "https://data.cityofnewyork.us/resource/wvxf-dwi5.json";
    const query = { $select: "violationid", $where: "class='A' OR class='B'" };

    const rows = await fetchSocrataBatches(endpoint, query, { pageSize: 2, fetchImpl: answerPage });
    expect(rows.map((row) => row[":id"])).toEqual(ids);
    expect(seenUrls.map((url) => url.searchParams.get("$where"))).toEqual([
      "(class='A' OR class='B')",
      "(class='A' OR class='B') AND :id > 'row-b'",
    ]);
    expect(seenUrls[0].searchParams.get("$order")).toBe(":id");

    const cutShort = fetchSocrataBatches(endpoint, query, { pageSize: 1, maxPages: 1, fetchImpl: answerPage });
    await expect(cutShort).rejects.toThrow(/maxPages/);
  });
});
