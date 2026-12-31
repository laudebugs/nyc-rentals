import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HAND_LOADS, sortSources } from "../../src/web/admin/hand-loads";

const INGEST_FOLDER = "scripts/ingest";
/** A daily job took over what this script loaded first. */
const REPLACED_SCRIPT = "ingest_building_record.mjs";

const source = (sourceId: string) => ({
  sourceId,
  name: sourceId,
  sourceUrl: null,
  recordCount: 1,
  retrievedOn: "2026-12-31",
});

describe("data loaded by hand", () => {
  it("lists every dataset that an import script records", () => {
    const recordedIds = readdirSync(INGEST_FOLDER)
      .filter((file) => file !== REPLACED_SCRIPT)
      .flatMap((file) => [...readFileSync(`${INGEST_FOLDER}/${file}`, "utf8").matchAll(/source_id: "([^"]+)"/g)])
      .map((match) => match[1]);
    const listedIds = HAND_LOADS.flatMap(({ sourceId }) => sourceId ?? []);
    expect(recordedIds.length).toBeGreaterThan(0);
    expect(listedIds.sort()).toEqual(recordedIds.sort());
  });

  it("names scripts that exist, and lists every import script", () => {
    const listed = new Set(HAND_LOADS.map(({ script }) => script));
    for (const script of listed) expect(existsSync(script), script).toBe(true);
    const runnable = readdirSync(INGEST_FOLDER)
      .filter((file) => file !== REPLACED_SCRIPT && file.endsWith(".mjs"))
      .filter((file) => readFileSync(`${INGEST_FOLDER}/${file}`, "utf8").startsWith("#!"));
    for (const file of runnable) expect(listed).toContain(`${INGEST_FOLDER}/${file}`);
  });

  it("puts each source in one table, and keeps a load that has no record", () => {
    const { byHand, byJobs } = sortSources([source("pluto-geo"), source("pipeline:citibike-stations")]);
    expect(byJobs.map(({ sourceId }) => sourceId)).toEqual(["pipeline:citibike-stations"]);
    expect(byHand).toHaveLength(HAND_LOADS.length);
    expect(byHand.filter(({ source: found }) => found).map(({ load }) => load.name)).toEqual(["Buildings"]);
  });
});
