import type { HouseholdNeed } from "../../shared/affordable-fit";
import { LARGEST_HOUSEHOLD } from "../../shared/income-limits";
import { BOROUGHS } from "../explorer/search";
import { flag, knownValue, toQuery, wholeNumber, withoutBlanks } from "../lib/search-values";

/** What the address bar holds on the page of affordable homes. */
export interface AffordableSearch {
  borough?: string;
  beds?: number;
  /** How many people will live in the home. */
  household?: number;
  /** What the household earns in a year, in dollars. */
  income?: number;
  /** Leaves out the buildings that only take names for a waiting list. */
  open?: true;
  adapted?: true;
  /** Leaves out the buildings for older people. */
  anyAge?: true;
}

export function readAffordableSearch(raw: Record<string, unknown>): AffordableSearch {
  return withoutBlanks({
    borough: knownValue(raw.borough, BOROUGHS),
    beds: wholeNumber(raw.beds, 4),
    household: wholeNumber(raw.household, LARGEST_HOUSEHOLD) || undefined,
    income: wholeNumber(raw.income, 1_000_000),
    open: flag(raw.open),
    adapted: flag(raw.adapted),
    anyAge: flag(raw.anyAge),
  });
}

/** More than the city has had open at once. */
const MOST_BUILDINGS = 200;

export const affordableApiAddress = (search: AffordableSearch): string =>
  `/api/affordable?${affordableQuery(search)}&limit=${MOST_BUILDINGS}`;

export const needOf = ({ beds, household, income }: AffordableSearch): HouseholdNeed => ({
  beds: beds ?? null,
  household: household ?? null,
  income: income ?? null,
});

export function affordableQuery({
  borough,
  beds,
  household,
  income,
  open,
  adapted,
  anyAge,
}: AffordableSearch): URLSearchParams {
  return toQuery({
    borough,
    beds,
    household,
    income,
    includeWaitingList: open ? false : undefined,
    adaptedOnly: adapted,
    anyAge,
  });
}
