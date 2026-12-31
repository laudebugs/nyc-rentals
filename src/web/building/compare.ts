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

export interface HomeFacts {
  label: string;
  /** Null when nobody stated it. */
  values: (string | null)[];
  best?: { index: number; label: string };
}

/** What sets the homes apart. Each fact holds one value for each home, in order. */
export function compareHomes(homes: readonly ComparedHome[], today: Day): HomeFacts[] {
  const fact = (label: string, describe: (compared: ComparedHome) => string | null | undefined): HomeFacts => ({
    label,
    values: homes.map((compared) => describe(compared) || null),
  });
  const withLowest = (
    facts: HomeFacts,
    label: string,
    numberOf: (compared: ComparedHome) => number | null | undefined,
  ) => {
    const index = indexOfLowest(homes.map(numberOf));
    return index === null ? facts : { ...facts, best: { index, label } };
  };
  const count = (value: number | null | undefined) => value?.toLocaleString("en-US");
  return [
    withLowest(
      fact("Rent", ({ home }) => {
        if (!home) return "Nothing listed";
        return home.rent === null ? null : formatUsd(home.rent);
      }),
      "Lowest",
      ({ home }) => home?.rent,
    ),
    fact("Size", ({ home }) => home && describeSize(home)),
    fact("Opens", ({ home }) => home && describeOpening(home, today)),
    fact("Fees", ({ home }) => home?.feesAsStated),
    fact("Voucher limit", ({ detail, home }) =>
      compareWithLimit(home?.rent ?? null, home?.beds ?? null, detail.benchmarks.hudZipSafmr),
    ),
    fact("Income needed", ({ detail }) => detail.applicationPolicy?.incomeMultiple),
    fact("Guarantor", ({ detail }) => detail.applicationPolicy?.guarantorPolicy),
    fact("Application fee", ({ detail }) => detail.applicationPolicy?.applicationFee),
    fact("Pets", ({ detail }) => detail.applicationPolicy?.petPolicy),
    withLowest(
      fact("Walk to the subway", ({ detail }) => {
        const stop = nearestSubway(detail);
        return stop && `${stop.walkMinutes} min to ${stop.stopName}`;
      }),
      "Shortest",
      ({ detail }) => nearestSubway(detail)?.walkMinutes,
    ),
    fact("Elevator", ({ detail }) => describeAccess(detail.building)),
    fact("Floors", ({ detail }) => count(detail.building.numFloors)),
    withLowest(
      fact("Open violations", ({ detail }) => count(detail.record?.openViolationsTotal)),
      "Fewest",
      ({ detail }) => detail.record?.openViolationsTotal,
    ),
    fact("Heat complaints, 12 months", ({ detail }) => count(detail.record?.heatComplaints12m)),
  ];
}

/** Who to ask about the home. A loan company's number is no use, so it is left out. */
export const contactFor = ({ detail, home }: ComparedHome): Recipient | null =>
  !home && detail.building.isMortgageServicer ? null : findRecipient(detail, home);
