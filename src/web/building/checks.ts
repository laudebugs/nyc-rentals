import type { Check } from "../../components/CheckList";
import type { Fact } from "../../components/FactList";
import { formatCapitals } from "../../lib/address";
import { formatDay } from "../../lib/days";
import type {
  BuildingDetailResponse,
  BuildingListingItem,
  BuildingRecordSummary,
  BuildingSignals,
} from "../../shared/types";
import { findAgent, isListedByManager } from "./contact";

/** The city's own pages about a building. A BBL is one digit of borough, five of block and four of lot. */
export function cityPages({ bbl, hpdBuildingId }: Pick<BuildingDetailResponse["building"], "bbl" | "hpdBuildingId">) {
  const [borough, block, lot] = [bbl.slice(0, 1), bbl.slice(1, 6), bbl.slice(6)];
  const housing = hpdBuildingId && {
    label: "Violations and complaints (HPD Online)",
    href: `https://hpdonline.nyc.gov/hpdonline/building/${encodeURIComponent(hpdBuildingId)}`,
  };
  return [
    ...(housing ? [housing] : []),
    {
      label: "Deeds and mortgages (ACRIS)",
      href: `https://a836-acris.nyc.gov/bblsearch/bblsearch.asp?borough=${borough}&block=${block}&lot=${lot}`,
    },
    {
      label: "Permits and safety (Department of Buildings)",
      href: `https://a810-bisweb.nyc.gov/bisweb/PropertyBrowseByBBLServlet?allborough=${borough}&allblock=${Number(block)}&alllot=${Number(lot)}`,
    },
  ];
}

/** What to ask about before applying. Each one is a question, and none says that anybody did wrong. */
export function checksBeforeApplying(detail: BuildingDetailResponse): Check[] {
  const { freshness, listings } = detail;
  const agent = findAgent(detail);
  const isByOther = (home: BuildingListingItem) => home.listerName !== null && !isListedByManager(detail, home);
  // A broker is never the manager, so only another kind of lister can have a name that differs.
  const broker = listings.find((home) => home.listerRole === "broker" && isByOther(home));
  const otherLister = listings.find((home) => home.listerRole !== "broker" && isByOther(home));
  const checks: (Check | false | null | undefined)[] = [
    freshness?.newDeedFlag && {
      result: "ask",
      title: "New deed filed",
      note: `${freshness.lastDeedDate ? `Dated ${formatDay(freshness.lastDeedDate)}. ` : ""}A deed can also move a building between related companies. Ask who the landlord is now.`,
    },
    freshness?.hpdStaleFlag && {
      result: "ask",
      title: "The owner may have changed",
      note: "The owner's registration with the city has run out, or is older than the deed. Ask who the landlord is now.",
    },
    broker && {
      result: "ask",
      title: "A broker lists homes here",
      note: `${broker.listerName} is a broker. Ask who signs the lease, and who pays the broker.`,
    },
    agent &&
      otherLister && {
        result: "ask",
        title: "The names differ",
        note: `${otherLister.listerName} lists a home here, and city records name ${formatCapitals(agent.displayName)}. Ask who signs the lease.`,
      },
    freshness?.dpsSubmetered && {
      result: "ask",
      title: "The building may bill for electricity itself",
      note: "The state has a submetering case on file. Ask what homes like this one pay each month.",
    },
  ];
  return checks.filter((check) => !!check);
}

const checkedOn = (day: string | null) =>
  day ? `Checked ${formatDay(day.slice(0, 10))}` : "Day of the check not stated";

/** The city's record in words. A null count is a gap in our copy, never a clean record. */
export function recordFacts(record: BuildingRecordSummary): Fact[] {
  const { openViolationsTotal, openViolationsC, heatComplaints12m, bedbugInfestedUnits, bedbugFilingYear } = record;
  const count = (value: number | null) => value?.toLocaleString("en-US") ?? null;
  const serious = openViolationsC ? `${count(openViolationsC)} of them the most serious kind. ` : "";
  const year = bedbugFilingYear ? `As the owner reported for ${bedbugFilingYear}. ` : "";
  return [
    {
      label: "Open violations",
      value: count(openViolationsTotal),
      note: `${serious}${checkedOn(record.violationsCheckedAt)}`,
    },
    {
      label: "Heat and hot water complaints, last 12 months",
      value: count(heatComplaints12m),
      note: checkedOn(record.complaintsCheckedAt),
    },
    {
      label: "Homes with bedbugs",
      value: count(bedbugInfestedUnits),
      note: `${year}${checkedOn(record.bedbugCheckedAt)}`,
    },
  ];
}

/** Court cases, permits and evictions in words. The city counts them for the whole building, not for one home. */
export function signalFacts(signals: BuildingSignals): Fact[] {
  const { courtCases24m, courtCasesOpen, renovationJobs12m, evictions24m, checkedAt } = signals;
  const stillOpen = courtCasesOpen > 0 ? `${courtCasesOpen.toLocaleString("en-US")} still open. ` : "";
  return [
    {
      label: "Housing court cases, last 2 years",
      value: courtCases24m.toLocaleString("en-US"),
      note: `${stillOpen}${checkedOn(checkedAt)}`,
    },
    {
      label: "Evictions by a city marshal, last 2 years",
      value: evictions24m.toLocaleString("en-US"),
      // 3,408 of 34,501 on 2026-12-31.
      note: `The city’s list names no building for 1 in 10, so there may be more. ${checkedOn(checkedAt)}`,
    },
    {
      label: "Renovation jobs with a permit, last 12 months",
      value: renovationJobs12m.toLocaleString("en-US"),
      note: checkedOn(checkedAt),
    },
  ];
}
