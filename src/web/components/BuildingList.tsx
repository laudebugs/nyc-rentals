import { useEffect, useRef } from "react";
import { FactList } from "../../components/FactList";
import { Tag } from "../../components/Tag";
import { formatUsd } from "../../lib/money";
import { formatSpan } from "../../lib/span";
import type { BuildingSearchItem } from "../../shared/types";
import { formatAddress } from "../lib/address";
import { ListPager, ResultState, type ResultStateProps } from "./ResultState";

const countOf = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

function rentWords({ observedRentMin: least, observedRentMax: most }: BuildingSearchItem): string | null {
  return least === null ? null : formatSpan(least, most, formatUsd);
}

const TIER_WORDS: Record<string, string> = {
  "single-building": "Owns this building only",
  small: "Small",
  "mid-size": "Mid-size",
  large: "Large",
  institutional: "Very large",
  "self-managed": "No company named",
  unknown: "Not known",
};
const KIND_WORDS: Record<string, string> = { elevator: "Elevator building", "walk-up": "Walk-up" };

function factsOf(building: BuildingSearchItem) {
  return [
    { label: "Homes", value: building.unitsRes.toLocaleString("en-US") },
    { label: "Floors", value: building.numFloors === null ? null : String(building.numFloors) },
    { label: "Built", value: building.yearBuilt ? String(building.yearBuilt) : null },
    { label: "Kind", value: KIND_WORDS[building.buildingCategory] ?? null },
    { label: "Owner", value: TIER_WORDS[building.ownerTier] ?? null },
    { label: "Manager", value: TIER_WORDS[building.agentTier] ?? null },
    { label: "Rent-stabilized homes", value: building.rgbStabilized ? "On the city's list" : "Not on the city's list" },
    { label: "Phone or email", value: building.hasDirectContact ? "Found" : "Not found yet" },
    { label: "ZIP code", value: building.zipcode },
  ];
}

interface BuildingRowProps {
  building: BuildingSearchItem;
  isChosen: boolean;
  onChoose: (bbl: string | undefined) => void;
}

function BuildingRow({ building, isChosen, onChoose }: BuildingRowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // A pin may choose a row that is out of sight.
    if (isChosen) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isChosen]);
  const rent = rentWords(building);
  const detailsId = `building-${building.bbl}`;
  return (
    <li ref={rowRef} className={isChosen ? "building-row chosen" : "building-row"}>
      <button
        type="button"
        aria-expanded={isChosen}
        aria-controls={isChosen ? detailsId : undefined}
        onClick={() => onChoose(isChosen ? undefined : building.bbl)}
      >
        <span>
          <span className="name">{formatAddress(building.address)}</span>
          <span className="note">
            {building.borough}. {countOf(building.unitsRes, "home", "homes")}
            {building.yearBuilt ? `, built ${building.yearBuilt}` : ""}
          </span>
          {building.rgbStabilized && <Tag>Rent-stabilized homes</Tag>}
        </span>
        <span className="building-rent">
          {rent ? <span className="num figure">{rent}</span> : <span className="soft">Nothing listed</span>}
          {building.activeListingCount > 0 && (
            <Tag kind="accent">{countOf(building.activeListingCount, "home to rent", "homes to rent")}</Tag>
          )}
        </span>
      </button>
      {isChosen && (
        <div id={detailsId} className="building-facts">
          <FactList facts={factsOf(building)} />
        </div>
      )}
    </li>
  );
}

interface BuildingListProps extends Pick<ResultStateProps, "isLoading" | "hasFailed" | "onRetry" | "onClear"> {
  buildings: readonly BuildingSearchItem[] | null;
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  /** Goes first when it is chosen on the map and is not on this page of the list. */
  chosen: BuildingSearchItem | undefined;
  onChoose: (bbl: string | undefined) => void;
}

export function BuildingList({ buildings, total, page, onPageChange, chosen, onChoose, ...state }: BuildingListProps) {
  const isListed = buildings?.some(({ bbl }) => bbl === chosen?.bbl);
  const rows = chosen && !isListed ? [chosen, ...(buildings ?? [])] : (buildings ?? []);
  return (
    <ResultState
      {...state}
      count={buildings === null ? null : rows.length}
      things="buildings"
      emptyText="No building on this part of the map passes every filter. Move the map, or drop a filter."
    >
      <ul className="building-rows">
        {rows.map((building) => (
          <BuildingRow
            key={building.bbl}
            building={building}
            isChosen={building.bbl === chosen?.bbl}
            onChoose={onChoose}
          />
        ))}
      </ul>
      <ListPager label="Pages of buildings" total={total} page={page} onChange={onPageChange} />
    </ResultState>
  );
}
