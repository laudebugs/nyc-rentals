import { incomeLimit } from "./income-limits";
import type { AffordableHome, AffordableOpportunityItem, HouseholdLimit } from "./types";

/** What a person looks for. Null means that they did not say. */
export interface HouseholdNeed {
  beds: number | null;
  /** How many people will live in the home. */
  household: number | null;
  /** What they earn together in a year, in dollars. */
  income: number | null;
}

/**
 * `fits` needs a household size, an income, and a notice that states the limits for exactly that size. `maybe` passes
 * every limit that is known, but the source leaves some out. Neither looks at age, disability, or whether a home is free.
 */
export type HouseholdFit = "fits" | "maybe" | "no";

/** The fewest and most people per home, by bedroom count: the widest range in the notices of December 2026. The last is open-ended. */
const PEOPLE_BY_BEDS = [
  [1, 2],
  [1, 3],
  [2, 5],
  [3, 7],
  [4, Number.POSITIVE_INFINITY],
] as const;

/** The highest share of the area median in each income band, from the highest band down. */
export const BAND_CEILINGS = [
  ["mid", 165],
  ["mi", 120],
  ["li", 80],
  ["vli", 50],
  ["eli", 30],
] as const;

function hasRoomFor(beds: number, household: number): boolean {
  const people = PEOPLE_BY_BEDS[beds];
  return people !== undefined && household >= people[0] && household <= people[1];
}

const isForOneSize = ({ sizeMin, sizeMax }: HouseholdLimit): boolean => sizeMin === sizeMax;

function passesLimit(home: AffordableHome, limit: HouseholdLimit, { beds, household, income }: HouseholdNeed): boolean {
  const sizes = beds === null ? home.beds : home.beds.filter((size) => size === beds);
  if (sizes.length === 0) return false;
  if (income !== null && (income < limit.incomeMin || income > limit.incomeMax)) return false;
  if (household === null) return true;
  if (household < limit.sizeMin || household > limit.sizeMax) return false;
  if (isForOneSize(limit)) return true;
  // A span states the highest income of its largest household, so a smaller one has a lower limit.
  const highest = home.amiPercent === null ? null : incomeLimit(household, home.amiPercent);
  return (
    sizes.some((size) => hasRoomFor(size, household)) && (income === null || highest === null || income <= highest)
  );
}

/** The homes whose notice states limits for exactly this household, and that it passes. Empty until both numbers are known. */
export function homesThatFit(homes: readonly AffordableHome[], need: HouseholdNeed): AffordableHome[] {
  if (need.household === null || need.income === null) return [];
  return homes.filter((home) => home.households.some((limit) => isForOneSize(limit) && passesLimit(home, limit, need)));
}

/** A lottery's highest income for this household. Null when some of its homes are in no band, or the size is unknown. */
function lotteryIncomeLimit({ amiUnits, totalAffordableUnits }: AffordableOpportunityItem, household: number | null) {
  if (household === null) return null;
  const homesInBands = BAND_CEILINGS.reduce((sum, [band]) => sum + (amiUnits[band] ?? 0), 0);
  if (homesInBands === 0 || homesInBands !== totalAffordableUnits) return null;
  const highestBand = BAND_CEILINGS.find(([band]) => (amiUnits[band] ?? 0) > 0);
  return highestBand ? incomeLimit(household, highestBand[1]) : null;
}

/** For a building without a list of homes: rules it out only on what the source does say. */
function mayFit(opportunity: AffordableOpportunityItem, { beds, household, income }: HouseholdNeed): boolean {
  const { bedSizes, incomeMin, incomeMax } = opportunity;
  if (beds !== null && !bedSizes.includes(beds)) return false;
  if (household !== null && bedSizes.length > 0) {
    const sizes = beds === null ? bedSizes : [beds];
    if (!sizes.some((size) => hasRoomFor(size, household))) return false;
  }
  if (income === null) return true;
  // The bands say nothing about the lowest income, which follows from a rent that the city does not publish here.
  const highest = incomeMax ?? lotteryIncomeLimit(opportunity, household);
  return income >= (incomeMin ?? 0) && (highest === null || income <= highest);
}

export function findFit(opportunity: AffordableOpportunityItem, need: HouseholdNeed): HouseholdFit {
  const { homes } = opportunity;
  if (homes.length === 0) return mayFit(opportunity, need) ? "maybe" : "no";
  if (homesThatFit(homes, need).length > 0) return "fits";
  return homes.some((home) => home.households.some((limit) => passesLimit(home, limit, need))) ? "maybe" : "no";
}
