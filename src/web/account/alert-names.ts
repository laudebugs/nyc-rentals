import { formatBeds } from "../../lib/beds";
import { formatUsd } from "../../lib/money";
import type { AffordableSearch } from "../affordable/search";
import { chosenFilters, type ExplorerSearch } from "../explorer/search";
import { boroughWords } from "./alert-places";

/** "Brooklyn, up to $3,000, 1 bed" */
export function nameOfSearch(search: ExplorerSearch): string {
  const [first, ...others] = chosenFilters(search).map(({ label }) => label);
  if (!first) return "Any home to rent";
  return [first, ...others.map((label) => label.replace(/^(Up|From|Has|Opens|Under|Rents)\b/, lower))].join(", ");
}

const lower = (word: string) => word.toLowerCase();

/** "Affordable homes for 2 people who earn $70,000" */
export function nameOfAffordable({ household, income, borough }: AffordableSearch): string {
  const people = household === undefined ? null : household === 1 ? "1 person" : `${household} people`;
  const earns = household === 1 ? "earns" : "earn";
  return [
    "Affordable homes",
    people && `for ${people}`,
    income !== undefined && (people ? `who ${earns} ${formatUsd(income)}` : `for an income of ${formatUsd(income)}`),
    borough && `in ${boroughWords(borough)}`,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The filters on the page of affordable homes, in words. */
export function affordableFilters({ borough, beds, household, income, open, adapted, anyAge }: AffordableSearch) {
  return [
    borough,
    beds !== undefined && formatBeds(beds),
    household !== undefined && (household === 1 ? "1 person" : `${household} people`),
    income !== undefined && `${formatUsd(income)} a year`,
    open && "Open now",
    adapted && "Adapted homes",
    anyAge && "Any age",
  ].filter((label): label is string => Boolean(label));
}
