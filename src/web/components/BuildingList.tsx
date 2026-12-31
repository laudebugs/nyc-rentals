import { useEffect, useRef } from "react";
import { FactList } from "../../components/FactList";
import { Tag } from "../../components/Tag";
import type { BuildingSearchItem } from "../../shared/types";
import { rentsToShow, rentWords } from "../explorer/rents";
import { formatAddress } from "../lib/address";
import { BuildingContact } from "./BuildingContact";
import { ListPager, ResultState, type ResultStateProps } from "./ResultState";

const countOf = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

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
    { label: "Size of the owner", value: TIER_WORDS[building.ownerTier] ?? null },
    { label: "Size of the manager", value: TIER_WORDS[building.agentTier] ?? null },
    { label: "Rent-stabilized homes", value: building.rgbStabilized ? "On the city's list" : "Not on the city's list" },
    { label: "ZIP code", value: building.zipcode },
  ];
}

interface BuildingRowProps {
  building: BuildingSearchItem;
  isChosen: boolean;
  /** False while a phone shows the map instead of the list. */
  isListShown: boolean;
  onChoose: (bbl: string | undefined) => void;
}

/** What the filters found in a building: every home to rent, or only those that fit. */
function homesWords(building: BuildingSearchItem): string {
  const { count } = rentsToShow(building);
  return building.matchingHomes
    ? countOf(count, "home fits", "homes fit")
    : countOf(count, "home to rent", "homes to rent");
}

function BuildingRow({ building, isChosen, isListShown, onChoose }: BuildingRowProps) {
  const rowRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // A pin may choose a row that is out of sight.
    if (isChosen && isListShown) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [isChosen, isListShown]);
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
          {building.isCityFinanced && <Tag>City-financed homes</Tag>}
        </span>
        <span className="building-rent">
          {rent ? <span className="num figure">{rent}</span> : <span className="soft">Nothing listed</span>}
          {building.activeListingCount > 0 && <Tag kind="accent">{homesWords(building)}</Tag>}
        </span>
      </button>
      {isChosen && (
        <div id={detailsId} className="building-facts">
          <BuildingContact bbl={building.bbl} />
          <FactList facts={factsOf(building)} />
        </div>
      )}
    </li>
  );
}

interface BuildingListProps
  extends Pick<ResultStateProps, "isLoading" | "hasFailed" | "onRetry" | "onClear" | "emptyText"> {
  buildings: readonly BuildingSearchItem[] | null;
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  /** Goes first when it is chosen on the map and is not on this page of the list. */
  chosen: BuildingSearchItem | undefined;
  isListShown: boolean;
  onChoose: (bbl: string | undefined) => void;
}

export function BuildingList(props: BuildingListProps) {
  const { buildings, total, page, onPageChange, chosen, isListShown, onChoose, ...state } = props;
  const isListed = buildings?.some(({ bbl }) => bbl === chosen?.bbl);
  const rows = chosen && !isListed ? [chosen, ...(buildings ?? [])] : (buildings ?? []);
  return (
    <ResultState {...state} count={buildings === null ? null : rows.length} things="buildings">
      <ul className="building-rows">
        {rows.map((building) => (
          <BuildingRow
            key={building.bbl}
            building={building}
            isChosen={building.bbl === chosen?.bbl}
            isListShown={isListShown}
            onChoose={onChoose}
          />
        ))}
      </ul>
      <ListPager label="Pages of buildings" total={total} page={page} onChange={onPageChange} />
    </ResultState>
  );
}
