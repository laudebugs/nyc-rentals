import { type ReactNode, useEffect, useRef } from "react";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { FactList } from "../../components/FactList";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { Pager } from "../../components/Pager";
import { Tag } from "../../components/Tag";
import { formatUsd } from "../../lib/money";
import type { BuildingSearchItem } from "../../shared/types";
import { formatAddress } from "../lib/address";

const countOf = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

function rentWords({ observedRentMin: least, observedRentMax: most }: BuildingSearchItem): string | null {
  if (least === null) return null;
  return most === null || most === least ? formatUsd(least) : `${formatUsd(least)} to ${formatUsd(most)}`;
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

interface ResultStateProps {
  isLoading: boolean;
  hasFailed: boolean;
  onRetry: () => void;
  /** Null until the first answer. */
  count: number | null;
  /** Such as "buildings". */
  things: string;
  emptyText: string;
  onClear: () => void;
  children: ReactNode;
}

/** What a list shows while it waits, when it failed and when nothing matches. Otherwise the rows. */
export function ResultState(props: ResultStateProps) {
  const { isLoading, hasFailed, onRetry, count, things, emptyText, onClear, children } = props;
  if (hasFailed) {
    return (
      <Notice
        kind="error"
        title={`The ${things} did not load`}
        actions={<Button onClick={onRetry}>Load them again</Button>}
      >
        Your filters are still set.
      </Notice>
    );
  }
  if (count === null) return <LoadingRows label={`Looking for ${things}`} count={5} />;
  if (count === 0 && !isLoading) {
    return (
      <EmptyState title={`No ${things} match`} actions={<Button onClick={onClear}>Clear all filters</Button>}>
        {emptyText}
      </EmptyState>
    );
  }
  return (
    // Old rows stay while the next ones load, and say so.
    <div className={isLoading ? "is-stale" : undefined} aria-busy={isLoading}>
      {children}
    </div>
  );
}

export const PAGE_SIZE = 50;

/** Pages below a list, once it has more than one. */
export function ListPager(props: { label: string; total: number; page: number; onChange: (page: number) => void }) {
  const pageCount = Math.ceil(props.total / PAGE_SIZE);
  if (pageCount <= 1) return null;
  return <Pager label={props.label} page={props.page} pageCount={pageCount} onChange={props.onChange} />;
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
