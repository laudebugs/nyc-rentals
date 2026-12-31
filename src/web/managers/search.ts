import type { ManagerSummary } from "../../shared/types";
import { BOROUGHS } from "../explorer/search";
import { flag, knownValue, text, withoutBlanks } from "../lib/search-values";

const SORT_KEYS = ["name", "buildings", "homes"] as const;
export const DEFAULT_SORT = "buildings";
export type ManagerSortKey = (typeof SORT_KEYS)[number];

/** What the address bar holds on the page of managers. */
export interface ManagersSearch {
  /** The list is the first view, so only the other one is written down. */
  view?: "split";
  borough?: string;
  /** The slug of the manager in the preview. */
  manager?: string;
  /** Without a key, the managers with the most buildings come first. */
  sort?: ManagerSortKey;
  /** Turns the usual order of the key around: names from A, numbers from the largest. */
  reversed?: true;
}

export function readManagersSearch(raw: Record<string, unknown>): ManagersSearch {
  return withoutBlanks({
    view: raw.view === "split" ? "split" : undefined,
    borough: knownValue(raw.borough, BOROUGHS),
    manager: text(raw.manager),
    sort: SORT_KEYS.find((key) => key === raw.sort),
    reversed: flag(raw.reversed),
  });
}

/** Opening the preview is a step, so that on a phone the Back button closes it. */
export const opensManager = (last: ManagersSearch, next: ManagersSearch): boolean =>
  last.manager === undefined && next.manager !== undefined;

/** A manager with what they run in the chosen borough, or in the whole city. */
export interface ManagerInArea {
  manager: ManagerSummary;
  buildings: number;
  homes: number;
}

const sum = (numbers: readonly number[]) => numbers.reduce((total, number) => total + number, 0);

/** With a borough, leaves out the managers that run nothing there. */
export function managersIn(managers: readonly ManagerSummary[], borough?: string): ManagerInArea[] {
  const everyone = managers.map((manager) => {
    const holdings = manager.boroughs.filter((holding) => !borough || holding.borough === borough);
    return {
      manager,
      buildings: sum(holdings.map((holding) => holding.buildings)),
      homes: sum(holdings.map((holding) => holding.homes)),
    };
  });
  return borough ? everyone.filter(({ buildings }) => buildings > 0) : everyone;
}

export function sortManagers(
  managers: readonly ManagerInArea[],
  { sort = DEFAULT_SORT, reversed }: Pick<ManagersSearch, "sort" | "reversed">,
): ManagerInArea[] {
  const byName = (one: ManagerInArea, other: ManagerInArea) =>
    one.manager.entityName.localeCompare(other.manager.entityName);
  const usualOrder = (one: ManagerInArea, other: ManagerInArea) =>
    sort === "name" ? byName(one, other) : other[sort] - one[sort];
  const direction = reversed ? -1 : 1;
  return [...managers].sort((one, other) => direction * usualOrder(one, other) || byName(one, other));
}
