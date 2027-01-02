import { formatAddress } from "../../lib/address";
import { countOf } from "../../lib/count";
import { formatUsd } from "../../lib/money";
import { todayInNewYork } from "../../lib/today";
import type { BuildingDetailResponse, ManagerDetailResponse } from "../../shared/types";
import { programsOf } from "../building/facts";

export function buildingTitle({ building }: BuildingDetailResponse): string {
  return `${formatAddress(building.address)}, ${building.borough}`;
}

/** Leads with what sets this building apart, because a search result cuts the end off. */
export function describeBuilding(detail: BuildingDetailResponse): string {
  const { building, listings, nearestTransit } = detail;
  const rents = listings.flatMap(({ rent }) => rent ?? []);
  const lowestRent = rents.length > 0 ? ` from ${formatUsd(Math.min(...rents))}` : "";
  const built = building.yearBuilt ? `, built in ${building.yearBuilt}` : "";
  const programs = programsOf(detail, todayInNewYork()).map(({ tagLabel, label }) => tagLabel ?? label);
  const station = nearestTransit.find(({ mode }) => mode === "subway");
  return [
    `${countOf(building.unitsRes, "home", "homes")}${built}.`,
    listings.length > 0 && `${listings.length} to rent${lowestRent}.`,
    programs.length > 0 && `${programs.join(", ")}.`,
    station && `${station.walkMinutes} min walk to ${station.stopName}.`,
    "Who manages it, the city’s records, and what to check before you apply.",
  ]
    .filter(Boolean)
    .join(" ");
}

export function describeManager({ manager, total }: ManagerDetailResponse): string {
  const holdings = total > 0 ? `${countOf(total, "building", "buildings")} in New York City. ` : "";
  const rules = "leasing contacts, income and guarantor rules, fees and documents";
  return manager.directLeasing
    ? `${holdings}How to rent from ${manager.entityName} without a broker: ${rules}.`
    : `${holdings}What ${manager.entityName} asks of renters: ${rules}.`;
}
