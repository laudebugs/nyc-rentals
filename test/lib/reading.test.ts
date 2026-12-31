import { describe, expect, it } from "vitest";
import { addDays, firstOfMonth, formatDay, formatTime, readDay, readTime, weeksOfMonth } from "../../src/lib/days";
import { readLink } from "../../src/lib/links";
import { readIncome, readRent } from "../../src/lib/money";
import { DEFAULT_THEME, readTheme, themeCookie } from "../../src/lib/theme";

describe("readRent", () => {
  it.each([
    ["$3,500", 3500],
    ["3500", 3500],
    ["3.5k", 3500],
    [" 4574 ", 4574],
    ["0", null],
    ["-5", null],
    ["900000", null],
    ["lots", null],
    ["", null],
  ])("reads %j as %j", (text, rent) => {
    expect(readRent(text)).toBe(rent);
  });
});

describe("readIncome", () => {
  it("reads what no rent could be, up to a million", () => {
    expect(readRent("60000")).toBeNull();
    expect(readIncome("60000")).toBe(60_000);
    expect(readIncome("45k")).toBe(45_000);
    expect(readIncome("2000000")).toBeNull();
  });
});

describe("readLink", () => {
  it.each([
    ["example.com", "https://example.com"],
    ["http://example.com/a?b=1", "http://example.com/a?b=1"],
    ["example.com:8080/x", "https://example.com:8080/x"],
    ["alex@example.com", "mailto:alex@example.com"],
    ["312-474-1300", "tel:3124741300"],
    ["+1 (312) 474-1300", "tel:+13124741300"],
    ["javascript:alert(1)", null],
    ["JaVaScRiPt:alert(1)", null],
    ["data:text/html,x", null],
    ["https://google.com@evil.com", null],
    ["exa\u200bmple.com", null],
    ["/managers", null],
    ["hello", null],
    ["", null],
  ])("reads %j as %j", (text, address) => {
    expect(readLink(text)).toBe(address);
  });
});

describe("days", () => {
  it.each([
    ["4 January 2027", "2027-01-04"],
    ["Jan 4, 2027", "2027-01-04"],
    ["2027-01-04", "2027-01-04"],
    ["29 Feb 2028", "2028-02-29"],
    ["31 February 2027", null],
    ["4 Smarch 2027", null],
    ["soon", null],
  ])("reads the day %j as %j", (text, day) => {
    expect(readDay(text)).toBe(day);
  });

  it.each([
    ["6:30 pm", "18:30"],
    ["6pm", "18:00"],
    ["12 am", "00:00"],
    ["12:15 pm", "12:15"],
    ["18:30", "18:30"],
    ["6", null],
    ["25:00", null],
    ["13 pm", null],
    ["6:75 pm", null],
  ])("reads the time %j as %j", (text, time) => {
    expect(readTime(text)).toBe(time);
  });

  it("writes days and times the way people say them", () => {
    expect(formatDay("2027-01-04")).toBe("4 January 2027");
    expect([formatTime("00:05"), formatTime("12:00"), formatTime("18:30")]).toEqual([
      "12:05 am",
      "12:00 pm",
      "6:30 pm",
    ]);
  });

  it("crosses the ends of months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(firstOfMonth("2026-12-31", 2)).toBe("2027-02-01");
  });

  it("lays a month out in weeks from Monday", () => {
    const weeks = weeksOfMonth("2027-01-15");
    expect(weeks[0]).toEqual([null, null, null, null, "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weeks.at(-1)?.[6]).toBe("2027-01-31");
  });
});

describe("the theme cookie", () => {
  it.each([
    { look: "dark", hasMoreContrast: true },
    { look: "light", hasMoreContrast: false },
  ] as const)("comes back as it was written: %j", (theme) => {
    const value = themeCookie(theme).split(";")[0]?.split("=")[1];
    expect(readTheme(value)).toEqual(theme);
  });

  it.each([undefined, "", "purple", "<script>"])("gives the default for %j", (cookie) => {
    expect(readTheme(cookie)).toEqual(DEFAULT_THEME);
  });
});
