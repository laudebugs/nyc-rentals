import type { Day } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import type { BuildingDetailResponse, BuildingListingItem } from "../../shared/types";
import { findRecipient, type Recipient } from "./contact";
import { describeAccess } from "./facts";
import { compareWithLimit, describeOpening, describeSize } from "./rents";

/** A building in Compare, with the home in it that stands for it. */
export interface ComparedHome {
  detail: BuildingDetailResponse;
  /** Null when the building has nothing listed. */
  home: BuildingListingItem | null;
}

/** The listing that the person picked. When it is gone, or none was picked, the one with the lowest rent. */
export function homeToCompare(
  { listings }: BuildingDetailResponse,
  listingKey: string | null,
): BuildingListingItem | null {
  const picked = listings.find((home) => home.listingKey === listingKey);
  if (picked) return picked;
  return [...listings].sort((one, other) => (one.rent ?? Infinity) - (other.rent ?? Infinity))[0] ?? null;
}

const nearestSubway = ({ nearestTransit }: BuildingDetailResponse) =>
  nearestTransit.filter(({ mode }) => mode === "subway").sort((one, other) => one.distanceM - other.distanceM)[0];

/** The place of the one lowest number. A tie, or a single number, is no best. */
export function indexOfLowest(numbers: readonly (number | null | undefined)[]): number | null {
  const known = numbers.filter((number) => typeof number === "number");
  if (known.length < 2) return null;
  const lowest = Math.min(...known);
  return known.filter((number) => number === lowest).length === 1 ? numbers.indexOf(lowest) : null;
}

export type FactLabel =
  | "Rent"
  | "Size"
  | "Opens"
  | "Fees"
  | "Voucher limit"
  | "Income needed"
  | "Guarantor"
  | "Application fee"
  | "Pets"
  | "Walk to the subway"
  | "Elevator"
  | "Floors"
  | "Open violations"
  | "Heat complaints, 12 months";

/** One fact, with the value of each home. */
export interface ComparedFact {
  label: FactLabel;
  /** Null when nobody stated it. */
  values: (string | null)[];
  best?: { index: number; label: string };
}

/** What sets the homes apart. Each fact holds one value for each home, in order. */
export function compareHomes(homes: readonly ComparedHome[], today: Day): ComparedFact[] {
  const factOf = (label: FactLabel, describe: (compared: ComparedHome) => string | null | undefined): ComparedFact => ({
    label,
    // `||` also turns empty text into a gap.
    values: homes.map((compared) => describe(compared) || null),
  });
  const withLowest = (
    fact: ComparedFact,
    bestWord: string,
    numberOf: (compared: ComparedHome) => number | null | undefined,
  ) => {
    const index = indexOfLowest(homes.map(numberOf));
    return index === null ? fact : { ...fact, best: { index, label: bestWord } };
  };
  /** What belongs to a home, for a building that may have none to rent. */
  const homeFactOf = (
    label: FactLabel,
    describe: (home: BuildingListingItem, detail: BuildingDetailResponse) => string | null,
  ) => factOf(label, ({ home, detail }) => (home ? describe(home, detail) : "Nothing listed"));
  const formatCount = (value: number | null | undefined) => value?.toLocaleString("en-US");
  return [
    withLowest(
      homeFactOf("Rent", ({ rent }) => (rent === null ? null : formatUsd(rent))),
      "Lowest",
      ({ home }) => home?.rent,
    ),
    homeFactOf("Size", describeSize),
    homeFactOf("Opens", (home) => describeOpening(home, today)),
    homeFactOf("Fees", ({ feesAsStated }) => feesAsStated),
    homeFactOf("Voucher limit", ({ rent, beds }, detail) =>
      compareWithLimit(rent, beds, detail.benchmarks.hudZipSafmr),
    ),
    factOf("Income needed", ({ detail }) => detail.applicationPolicy?.incomeMultiple),
    factOf("Guarantor", ({ detail }) => detail.applicationPolicy?.guarantorPolicy),
    factOf("Application fee", ({ detail }) => detail.applicationPolicy?.applicationFee),
    factOf("Pets", ({ detail }) => detail.applicationPolicy?.petPolicy),
    withLowest(
      factOf("Walk to the subway", ({ detail }) => {
        const stop = nearestSubway(detail);
        return stop && `${stop.walkMinutes} min to ${stop.stopName}`;
      }),
      "Shortest",
      ({ detail }) => nearestSubway(detail)?.walkMinutes,
    ),
    factOf("Elevator", ({ detail }) => describeAccess(detail.building)),
    factOf("Floors", ({ detail }) => formatCount(detail.building.numFloors)),
    withLowest(
      factOf("Open violations", ({ detail }) => formatCount(detail.record?.openViolationsTotal)),
      "Fewest",
      ({ detail }) => detail.record?.openViolationsTotal,
    ),
    factOf("Heat complaints, 12 months", ({ detail }) => formatCount(detail.record?.heatComplaints12m)),
  ];
}

/** Who to ask about the home. A loan company's number is no use, so it is left out. */
export const contactFor = ({ detail, home }: ComparedHome): Recipient | null =>
  !home && detail.building.isMortgageServicer ? null : findRecipient(detail, home);
