import { BOROUGHS, INCOME_BANDS } from "../explorer/search";
import { flag, knownValue, toQuery, wholeNumber, withoutBlanks } from "../lib/search-values";

/** What the address bar holds on the page of affordable homes. */
export interface AffordableSearch {
  borough?: string;
  beds?: number;
  /** What the household earns in a year, in dollars. */
  income?: number;
  band?: string;
  /** Leaves out the buildings that only take names for a waiting list. */
  open?: true;
  adapted?: true;
}

export function readAffordableSearch(raw: Record<string, unknown>): AffordableSearch {
  return withoutBlanks({
    borough: knownValue(raw.borough, BOROUGHS),
    beds: wholeNumber(raw.beds, 4),
    income: wholeNumber(raw.income, 1_000_000),
    band: knownValue(raw.band, Object.keys(INCOME_BANDS)),
    open: flag(raw.open),
    adapted: flag(raw.adapted),
  });
}

export function affordableQuery({ borough, beds, income, band, open, adapted }: AffordableSearch): URLSearchParams {
  return toQuery({
    borough,
    beds,
    income,
    amiTier: band,
    includeWaitingList: open ? false : undefined,
    adaptedOnly: adapted,
  });
}
