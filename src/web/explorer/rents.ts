import { formatUsd } from "../../lib/money";
import { formatSpan } from "../../lib/span";
import type { BuildingSearchItem, MatchingHomes } from "../../shared/types";

/** The homes that pass the filters, or all of the building's when no filter is about a home. */
export const rentsToShow = (building: BuildingSearchItem): MatchingHomes =>
  building.matchingHomes ?? {
    count: building.activeListingCount,
    rentMin: building.observedRentMin,
    rentMax: building.observedRentMax,
  };

export function rentWords(building: BuildingSearchItem): string | null {
  const { rentMin, rentMax } = rentsToShow(building);
  return rentMin === null ? null : formatSpan(rentMin, rentMax, formatUsd);
}
