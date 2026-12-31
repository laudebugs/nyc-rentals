import { describe, expect, it } from "vitest";
import type {
  AffordableOpportunityItem,
  BuildingDetailResponse,
  BuildingEntityItem,
  BuildingListingItem,
} from "../../src/shared/types";
import { checksBeforeApplying, cityPages, recordFacts, signalFacts } from "../../src/web/building/checks";
import { canBeReached, findManager, findRecipient } from "../../src/web/building/contact";
import { applicationFacts, describeAccess, ownershipOf, programsOf } from "../../src/web/building/facts";
import { mailtoHref, moveInMonths, otherStreets, smsHref, writeMessage } from "../../src/web/building/inquiry";
import {
  benchmarkSources,
  compareWithLimit,
  describeOpening,
  rentsBySize,
  yearlyRents,
} from "../../src/web/building/rents";
import { AGENT, BENCHMARK, buildingDetail, HOME } from "./building-detail-fixture";

const withAgent = (agent: Partial<BuildingEntityItem>) => buildingDetail({ entities: [{ ...AGENT, ...agent }] });
const home = (details: Partial<BuildingListingItem>): BuildingListingItem => ({ ...HOME, ...details });

describe("programsOf", () => {
  const labelsWith = (details: Partial<AffordableOpportunityItem>) => {
    const pathway = { pathwayKind: "open-lottery", openNow: true, lotteryEndDate: null, ...details };
    const detail = buildingDetail({ affordablePathways: [pathway as AffordableOpportunityItem] });
    return programsOf(detail, "2026-12-31").map(({ label }) => label);
  };

  it("tags a building whose lottery is open, up to and on its last day", () => {
    expect(labelsWith({})).toContain("Open lottery");
    expect(labelsWith({ lotteryEndDate: "2026-12-31" })).toContain("Open lottery");
    expect(labelsWith({ lotteryEndDate: "2026-12-30" })).not.toContain("Open lottery");
    expect(labelsWith({ openNow: false })).not.toContain("Open lottery");
  });

  it("tags a city re-rental while homes or a waiting list are open", () => {
    const labels = (openNow: boolean, waitingList: boolean) =>
      labelsWith({ pathwayKind: "nychdc-rerental", nychdcRerental: true, openNow, waitingList });
    expect(labels(true, false)).toContain("City re-rental");
    expect(labels(false, true)).toContain("City re-rental");
    expect(labels(false, false)).not.toContain("City re-rental");
  });
});

describe("findRecipient", () => {
  it("sends a question about another company's listing to that company, never to the manager", () => {
    const listed = home({ listerName: "Olivia Illouz", listerContact: "+19174508178", listerMatchesAgent: false });
    const recipient = findRecipient(withAgent({}), listed);
    expect(recipient).toMatchObject({ name: "Olivia Illouz", phone: "+19174508178", email: null });
  });

  it("asks the manager about their own listing, and about any home that opens", () => {
    expect(findRecipient(withAgent({}), home({ listerMatchesAgent: true }))?.phone).toBe("212-210-6666");
    expect(findRecipient(withAgent({}), null)?.phone).toBe("212-210-6666");
  });

  it("knows the manager under the name they list with, whatever the city writes", () => {
    const detail = { ...withAgent({ displayName: "ROSE PROPERTY MGMT GRP LLC" }) };
    detail.leasingPortals = [
      { portalUrl: "https://rose.test", portalType: null, firmName: "Rose Co.", matchConfidence: null },
    ];
    const listed = home({ listerName: "ROSE CO", listerRole: "manager", listerMatchesAgent: false });
    expect(findRecipient(detail, listed)?.phone).toBe("212-210-6666");
    expect(checksBeforeApplying({ ...detail, listings: [listed] })).toEqual([]);
  });

  it("reads an email address, and leaves out a contact that is neither", () => {
    expect(findRecipient(withAgent({}), home({ listerContact: "a@firm.test" }))?.email).toBe("a@firm.test");
    expect(findRecipient(withAgent({}), home({ listerContact: "null" }))).toMatchObject({ phone: null, email: null });
  });
});

describe("findManager", () => {
  it("names no contact for a mortgage servicer, or for a contact without a source", () => {
    expect(findManager(withAgent({ isMortgageServicer: true }))).toBeNull();
    const unsourced = findManager(withAgent({ contactSourceUrl: null }));
    expect(unsourced && canBeReached(unsourced)).toBe(false);
  });

  it("marks a contact from a business directory", () => {
    expect(findManager(withAgent({ contactSourceType: "directory" }))?.isFromDirectory).toBe(true);
  });
});

describe("the inquiry", () => {
  const inquiry = { address: "66 Pine Street", home: null, beds: 1, moveIn: "2027-02-01", name: " Sam " };

  it("asks for the size and month chosen, and signs with the name", () => {
    const message = writeMessage(inquiry);
    expect(message).toContain("a home (1 bed) at 66 Pine Street, to move in around February 2027");
    expect(message.endsWith("Thank you,\nSam")).toBe(true);
  });

  it("names the listed home, with only what the listing states", () => {
    const listed = home({ unit: "12B", beds: null, rent: 3200 });
    expect(writeMessage({ ...inquiry, home: listed })).toContain("66 Pine Street, Apt 12B, $3,200?");
  });

  it("uses the street that the lister uses for a building on a corner", () => {
    const listed = home({ addressRaw: "88 Leonard Street, Apt 300" });
    expect(writeMessage({ ...inquiry, address: "343 Broadway", home: listed })).toContain("88 Leonard Street, Apt 12B");
    expect(otherStreets("343 Broadway", [listed, listed, home({})])).toEqual(["88 Leonard Street"]);
    expect(otherStreets("516 East 80 Street", [home({ addressRaw: "516 East 80th Street, Apt 2" })])).toEqual([]);
  });

  it("writes a text message without the extension of the number", () => {
    expect(smsHref("tel:+12122106666,152", "Hi & bye")).toBe("sms:+12122106666?&body=Hi%20%26%20bye");
  });

  it("keeps every character of the message in the email link", () => {
    const href = mailtoHref("info@firm.test", "Homes & rent", "Hello,\n\nIs 5% off?");
    expect(href).toBe("mailto:info@firm.test?subject=Homes%20%26%20rent&body=Hello%2C%0D%0A%0D%0AIs%205%25%20off%3F");
  });

  it("offers the next twelve months, also across a new year", () => {
    const months = moveInMonths("2026-12-31");
    expect([months.length, months[0], months.at(-1)]).toEqual([12, "2027-01-01", "2027-12-01"]);
  });
});

describe("checks before applying", () => {
  it("asks who the landlord is after a new deed, and who signs when the names differ", () => {
    const detail: BuildingDetailResponse = {
      ...withAgent({}),
      listings: [home({ listerName: "Olivia Illouz" }), home({ listerName: "Pine LLC", listerRole: "owner" })],
      freshness: {
        amenities: [],
        lastDeedDate: "2026-02-25",
        hpdStaleFlag: true,
        newDeedFlag: true,
        dpsSubmetered: null,
        dpsDocUrl: null,
      },
    };
    const checks = checksBeforeApplying(detail);
    expect(checks.map(({ title }) => title)).toEqual([
      "New deed filed",
      "The owner may have changed",
      "A broker lists homes here",
      "The names differ",
    ]);
    expect(checks.every(({ result }) => result === "ask")).toBe(true);
  });

  it("splits the BBL into borough, block and lot for the city's pages", () => {
    const pages = cityPages({ bbl: "1000410001", hpdBuildingId: null }).map(({ href }) => href);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("borough=1&block=00041&lot=0001");
    expect(pages[1]).toContain("allborough=1&allblock=41&alllot=1");
  });

  it("tells a clean record from a gap in the record", () => {
    const facts = recordFacts({
      hpdRegistered: true,
      openViolationsTotal: 0,
      openViolationsA: 0,
      openViolationsB: 0,
      openViolationsC: 0,
      heatComplaints12m: null,
      bedbugInfestedUnits: 2,
      bedbugFilingYear: 2025,
      violationsCheckedAt: "2026-12-31",
      complaintsCheckedAt: null,
      bedbugCheckedAt: "2026-12-31",
    });
    expect(facts.map(({ value }) => value)).toEqual(["0", null, "2"]);
    expect(facts[0]?.note).toBe("Checked 31 December 2026");
  });
});

describe("signalFacts", () => {
  const signals = {
    courtCases24m: 0,
    courtCasesOpen: 0,
    renovationJobs12m: 0,
    evictions24m: 0,
    checkedAt: "2026-12-31",
  };

  it("shows a zero with the day of the check", () => {
    const facts = signalFacts(signals);
    expect(facts.map(({ value }) => value)).toEqual(["0", "0", "0"]);
    expect(facts.map(({ note }) => note)).toEqual(Array(3).fill("Checked 31 December 2026"));
  });

  it("says how many court cases are still open", () => {
    const [courtCases] = signalFacts({ ...signals, courtCases24m: 1204, courtCasesOpen: 3 });
    expect(courtCases).toMatchObject({ value: "1,204", note: "3 still open. Checked 31 December 2026" });
  });
});

describe("what kind of building it is", () => {
  const { building } = buildingDetail();

  it("tells condos and co-ops from rental buildings", () => {
    expect(ownershipOf({ ...building, isCondo: true })).toBe("Condo");
    expect(ownershipOf({ ...building, bldgClass: "D4" })).toBe("Co-op");
    expect(ownershipOf({ ...building, bldgClass: "D8" })).toBe("Rental building");
  });

  it("guesses at an elevator only in a tall building, and says that it is a guess", () => {
    expect(describeAccess({ ...building, buildingCategory: "unknown", numFloors: 7 })).toBe("Likely an elevator");
    expect(describeAccess({ ...building, buildingCategory: "unknown", numFloors: 6 })).toBe("Elevator not on file");
  });

  it("puts what is usual in the city beside a rule that nobody stated", () => {
    const [income] = applicationFacts(buildingDetail());
    expect(income).toMatchObject({ value: null, note: "Usual in the city: 40 times the monthly rent, a year" });
  });
});

describe("rents", () => {
  const month = (name: string, rent: number | null) => ({ month: name, medianAskingRent: rent, yoyChangePct: null });

  it("shows the middle rent of each year after the last gap", () => {
    const history = ["2020-01", "2022-01", "2023-01", "2024-01"].map((name, index) => month(name, 1000 * (index + 1)));
    history.push(month("2024-02", 5000), month("2024-03", null));
    expect(yearlyRents(history)).toEqual({ firstYear: 2022, rents: [2000, 3000, 4500] });
  });

  it("shows no trend for too few years", () => {
    expect(yearlyRents([])).toBeNull();
    expect(yearlyRents([month("2025-01", 3000), month("2026-01", 3100)])).toBeNull();
  });

  it("says a home is free once its opening day has passed", () => {
    const opening = { availableImmediate: false, availableDate: "2027-01-10", moveOutDate: null };
    expect(describeOpening(opening, "2026-12-31")).toBe("Opens 10 January 2027");
    expect(describeOpening(opening, "2027-01-10")).toBe("Free now");
  });

  it("compares a rent with the voucher limit for its size", () => {
    expect(compareWithLimit(3000, 0, BENCHMARK)).toBe("$200 under the voucher limit");
    expect(compareWithLimit(3500, 1, BENCHMARK)).toBe("$100 over the voucher limit");
    expect(compareWithLimit(3500, null, BENCHMARK)).toBeNull();
    expect(compareWithLimit(3500, 5, BENCHMARK)).toBeNull();
  });

  it("labels each figure with its kind, place, date and source", () => {
    const asking = { ...BENCHMARK, asOfPeriod: "2026-11", rentStudio: 3485 };
    const paid = { ...BENCHMARK, rentAll: 2350, fiscalYear: 2024 };
    const benchmarks = { streetEasyAsking: asking, hudZipSafmr: BENCHMARK, acsRentPaid: paid };
    expect(rentsBySize(benchmarks)[0]).toEqual({ label: "Studio", value: "$3,485", note: "Voucher limit $3,200" });
    const words = benchmarkSources(benchmarks, "Manhattan").map((source) => source.words);
    expect(words[0]).toContain("Middle asking rent in Manhattan, November 2026, from StreetEasy");
    expect(words[1]).toContain("ZIP code 10038, 2026");
    expect(words[2]).toContain("around this building (its census tract): $2,350, from the 2024 census");
    expect(words[2]).toContain("homes of all sizes and long-term tenants");
  });

  it("says that a rent paid at the top of the survey's scale is a lower limit", () => {
    const paid = { ...BENCHMARK, rentAll: 3501, fiscalYear: 2024 };
    const benchmarks = { streetEasyAsking: null, hudZipSafmr: null, acsRentPaid: paid };
    expect(benchmarkSources(benchmarks, "Manhattan")[0]?.words).toContain("(its census tract): more than $3,500, from");
  });
});
