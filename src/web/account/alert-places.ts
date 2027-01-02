import type { Bbox } from "../../shared/types";
import { type AffordableSearch, affordableQuery } from "../affordable/search";
import type { AlertPlace } from "../components/AlertOffer";
import { buildingsQuery, type ExplorerSearch } from "../explorer/search";
import { toQuery } from "../lib/search-values";

/** The boroughs in a sentence: "the Bronx". */
export const boroughWords = (borough: string) => (borough === "Bronx" ? "the Bronx" : borough);

const pageOf = (path: string, search: object) => `${path}?${toQuery({ ...search })}`;

/** Where an alert for this search can look: what the map shows now, or everywhere the filters allow. */
export function searchPlaces(search: ExplorerSearch, bounds: Bbox | null): [AlertPlace, ...AlertPlace[]] {
  // The alert shows no building, page of the list or transit lines.
  const { at, view: _view, building: _building, page: _page, layers: _layers, buses: _buses, ...filters } = search;
  const everywhere: AlertPlace = {
    label: search.borough ? `All of ${boroughWords(search.borough)}` : "The whole city",
    query: String(buildingsQuery(filters, null)),
    page: pageOf("/", filters),
  };
  // A typed address is looked for in the whole city, wherever the map is.
  if (!bounds || search.q) return [everywhere];
  const onMap: AlertPlace = {
    label: "The part on the map",
    query: String(buildingsQuery(filters, bounds)),
    page: pageOf("/", { ...filters, at }),
  };
  return [onMap, everywhere];
}

export const affordablePlaces = (search: AffordableSearch): [AlertPlace] => [
  { label: "The whole list", query: String(affordableQuery(search)), page: pageOf("/affordable", search) },
];
