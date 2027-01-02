import { describe, expect, it } from "vitest";
import { affordableQuery, readAffordableSearch } from "../../src/web/affordable/search";
import { formatPhone, phoneHref } from "../../src/web/lib/phone";
import { readStopSigns } from "../../src/web/map/stop-signs";
import { describeStop } from "../../src/web/map/useStopPopup";

describe("phoneHref", () => {
  it.each([
    ["(212) 210-6666", "tel:+12122106666"],
    ["888.710.9962", "tel:+18887109962"],
    ["+1-212-977-5000", "tel:+12129775000"],
    ["212-348-3248 ext. 152", "tel:+12123483248,152"],
  ])("turns %j into %j", (phone, href) => {
    expect(phoneHref(phone)).toBe(href);
  });
});

describe("describeStop", () => {
  it("names the docks of a bike station, and says when the count is missing", () => {
    expect(describeStop({ mode: "citibike", name: "Broadway & W 48 St", capacity: 39 })).toBe(
      "Broadway & W 48 St. 39 docks",
    );
    expect(describeStop({ mode: "citibike", name: "Broadway & W 48 St", capacity: 0 })).toBe(
      "Broadway & W 48 St. Docks not stated",
    );
  });

  it("names any other stop, and leaves its lines to the signs", () => {
    expect(describeStop({ mode: "subway", name: "Fulton St", lines: '["2","3"]' })).toBe("Fulton St");
  });
});

describe("readStopSigns", () => {
  it("reads a map tile's list, and holds no sign for a stop without lines", () => {
    expect(readStopSigns('["2","3"]')).toEqual(["2", "3"]);
    expect([readStopSigns("null"), readStopSigns(""), readStopSigns(undefined)]).toEqual([[], [], []]);
  });
});

describe("formatPhone", () => {
  it("writes American numbers one way, and leaves the others alone", () => {
    const written = ["212.535.0500", "+1-212-977-5000", "(212) 210-6666", "212-348-3248 ext. 152"].map(formatPhone);
    expect(written).toEqual(["(212) 535-0500", "(212) 977-5000", "(212) 210-6666", "212-348-3248 ext. 152"]);
  });
});

describe("the search of affordable homes", () => {
  it("keeps waiting lists unless the person asks for open buildings", () => {
    const query = (raw: Record<string, unknown>) => affordableQuery(readAffordableSearch(raw)).toString();
    expect(query({ income: 60000, beds: 0 })).toBe("beds=0&income=60000");
    expect(query({ household: "3", income: 60000 })).toBe("household=3&income=60000");
    expect([query({ household: 0 }), query({ household: 9 })]).toEqual(["", ""]);
    expect(query({ open: true, anyAge: "true", junk: 1 })).toBe("includeWaitingList=false&anyAge=true");
  });
});
