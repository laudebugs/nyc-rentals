import type { Fact } from "../../components/FactList";
import type { Day } from "../../lib/days";
import type { AffordableOpportunityItem, BuildingDetailResponse } from "../../shared/types";
import { type OWNERSHIP_TERMS, PROGRAM_TERMS, type Term } from "../terms/terms";

type Building = BuildingDetailResponse["building"];

/** Co-ops in the city's list of building classes. C6 and C8 are walk-ups, and the rest have an elevator or were lofts. */
const CO_OP_CLASSES = new Set(["C6", "C8", "CC", "D0", "D4", "DC"]);
/** City rules ask for an elevator at about this height, so a taller building without a class likely has one. */
const LIKELY_ELEVATOR_FLOORS = 7;

export const TIER_WORDS: Readonly<Record<string, string>> = {
  "single-building": "This building only",
  small: "Small",
  "mid-size": "Mid-size",
  large: "Large",
  institutional: "Very large",
  "self-managed": "No company named",
  unknown: "Not known",
};

export function ownershipOf({ isCondo, bldgClass }: Building): keyof typeof OWNERSHIP_TERMS {
  if (isCondo) return "Condo";
  return CO_OP_CLASSES.has(bldgClass ?? "") ? "Co-op" : "Rental building";
}

export function describeAccess({ buildingCategory, numFloors }: Building): string {
  if (buildingCategory === "elevator") return "Elevator";
  if (buildingCategory === "walk-up") return "Walk-up";
  return (numFloors ?? 0) >= LIKELY_ELEVATOR_FLOORS ? "Likely an elevator" : "Elevator not on file";
}

export const HOUSING_AUTHORITY_PAGE = "https://www.nyc.gov/site/nycha/eligibility/apply.page";

/** Run by the Housing Authority itself. Some of its buildings have a private manager, who rents them out. */
export const isPublicHousing = ({ affordablePathways }: BuildingDetailResponse): boolean =>
  affordablePathways.some(({ isNycha, nychaPrivatelyManaged }) => isNycha && !nychaPrivatelyManaged);

/** The programs that hold rents down here. */
export function programsOf({ building, affordablePathways }: BuildingDetailResponse, today: Day): Term[] {
  const has = (test: (pathway: AffordableOpportunityItem) => boolean) => affordablePathways.some(test);
  const isHere: Record<keyof typeof PROGRAM_TERMS, boolean> = {
    stabilized: building.rgbStabilized,
    "mitchell-lama": has((pathway) => pathway.isMitchellLama),
    "housing-connect": has(
      ({ pathwayKind, openNow, lotteryEndDate }) =>
        pathwayKind === "open-lottery" && openNow && (lotteryEndDate === null || lotteryEndDate >= today),
    ),
    nychdc: has(({ nychdcRerental, openNow, waitingList }) => nychdcRerental && (openNow || waitingList)),
    nycha: has((pathway) => pathway.isNycha && !pathway.nychaPrivatelyManaged),
    "nycha-private": has((pathway) => pathway.nychaPrivatelyManaged),
    production: has((pathway) => pathway.pathwayKind === "production"),
  };
  return Object.entries(PROGRAM_TERMS).flatMap(([key, term]) =>
    isHere[key as keyof typeof PROGRAM_TERMS] ? [term] : [],
  );
}

const sumOf = (counts: readonly (number | null)[]) => counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);

/** How many homes the city paid towards, for each income band and size. Sizes and bands without a home are left out. */
export function financedHomes({ affordablePathways }: BuildingDetailResponse): Fact[] {
  const projects = affordablePathways.filter(({ pathwayKind }) => pathwayKind === "production");
  const counts: [string, number][] = [
    ["Extremely low income", sumOf(projects.map(({ amiUnits }) => amiUnits.eli))],
    ["Very low income", sumOf(projects.map(({ amiUnits }) => amiUnits.vli))],
    ["Low income", sumOf(projects.map(({ amiUnits }) => amiUnits.li))],
    ["Moderate income", sumOf(projects.map(({ amiUnits }) => amiUnits.mi))],
    ["Middle income", sumOf(projects.map(({ amiUnits }) => amiUnits.mid))],
    ["Studios", sumOf(projects.map(({ bedroomUnits }) => bedroomUnits.studio))],
    ["1 bed", sumOf(projects.map(({ bedroomUnits }) => bedroomUnits.br1))],
    ["2 beds", sumOf(projects.map(({ bedroomUnits }) => bedroomUnits.br2))],
    ["3 beds", sumOf(projects.map(({ bedroomUnits }) => bedroomUnits.br3))],
    ["4 beds or more", sumOf(projects.map(({ bedroomUnits }) => bedroomUnits.br4plus))],
  ];
  return counts
    .filter(([, count]) => count > 0)
    .map(([label, count]) => ({ label, value: count.toLocaleString("en-US") }));
}

/** What the manager asks of people who apply. A gap stands beside what is usual in the city, and says so. */
export function applicationFacts({ applicationPolicy: policy }: BuildingDetailResponse): Fact[] {
  const facts = [
    { label: "Income", value: policy?.incomeMultiple, usual: "Usual in the city: 40 times the monthly rent, a year" },
    {
      label: "Guarantor",
      value: policy?.guarantorPolicy,
      usual: "Usual in the city: 80 times the monthly rent, a year",
    },
    {
      label: "Application fee",
      value: policy?.applicationFee,
      usual: "State law: $20 at most for credit and background checks",
    },
    { label: "Pets", value: policy?.petPolicy, usual: "It differs by building, so ask" },
    {
      label: "Papers",
      value: policy?.requiredDocs.join(", "),
      usual: "Usual in the city: photo ID, pay stubs and bank statements",
    },
  ];
  return facts.map(({ label, value, usual }) => (value ? { label, value } : { label, value: null, note: usual }));
}
