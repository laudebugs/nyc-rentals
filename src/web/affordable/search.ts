import { BOROUGHS } from "../explorer/search";
import { flag, knownValue, toQuery, wholeNumber, withoutBlanks } from "../lib/search-values";

/** What the address bar holds on the page of affordable homes. */
export interface AffordableSearch {
  borough?: string;
  beds?: number;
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

export function affordableQuery({ borough, beds, income, open, adapted, anyAge }: AffordableSearch): URLSearchParams {
  return toQuery({
    borough,
    beds,
    income,
    includeWaitingList: open ? false : undefined,
    adaptedOnly: adapted,
    anyAge,
  });
}
