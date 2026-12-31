import { describe, expect, it } from "vitest";
import { buildTractUpdates, toTractGeoid } from "../../scripts/ingest/ingest_census_tracts.mjs";

describe("census tracts of buildings", () => {
  it.each([
    ["1000700", "36061000700"],
    ["2000100", "36005000100"],
    ["3026400", "36047026400"],
    ["4040302", "36081040302"],
    ["5000300", "36085000300"],
    ["6000100", null],
    ["264", null],
    [undefined, null],
  ])("turns the city's tract code %s into the census code %s", (cityCode, geoid) => {
    expect(toTractGeoid(cityCode)).toBe(geoid);
  });

  it("updates the buildings of a tract together and leaves out lots without a tract", () => {
    const updates = buildTractUpdates([
      { bbl: "3061820072.00000000", bct2020: "3026400" },
      { bbl: "3061820073.00000000", bct2020: "3026400" },
      { bbl: "1000050010.00000000", bct2020: "1000900" },
      { bbl: "1000050011.00000000" },
    ]);
    expect(updates).toEqual([
      "UPDATE buildings SET census_tract = '36047026400' WHERE bbl IN ('3061820072', '3061820073');",
      "UPDATE buildings SET census_tract = '36061000900' WHERE bbl IN ('1000050010');",
    ]);
  });

  it("splits a tract with many buildings, so no statement outgrows D1's limit", () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({ bbl: String(3000000000 + i), bct2020: "3026400" }));
    expect(buildTractUpdates(rows)).toHaveLength(2);
  });
});
