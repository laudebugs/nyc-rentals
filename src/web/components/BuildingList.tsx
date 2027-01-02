import { Tag } from "../../components/Tag";
import { formatAddress } from "../../lib/address";
import { countOf } from "../../lib/count";
import type { BuildingSearchItem } from "../../shared/types";
import { rentsToShow, rentWords } from "../explorer/rents";
import { TermTag } from "../terms/TermTag";
import { PROGRAM_TERMS } from "../terms/terms";
import { ListPager, ResultState, type ResultStateProps } from "./ResultState";
import { SaveIconButton } from "./SaveBuilding";

/** The row to give the keyboard back to when the building's panel closes. */
export const rowIdOf = (bbl: string) => `building-${bbl}`;

interface BuildingRowProps {
  building: BuildingSearchItem;
  onChoose: (bbl: string) => void;
}

/** What the filters found in a building: every home to rent, or only those that fit. */
function homesWords(building: BuildingSearchItem): string {
  const { count } = rentsToShow(building);
  return building.matchingHomes
    ? countOf(count, "home fits", "homes fit")
    : countOf(count, "home to rent", "homes to rent");
}

function BuildingRow({ building, onChoose }: BuildingRowProps) {
  const rent = rentWords(building);
  return (
    <li className="building-row can-save">
      <button type="button" id={rowIdOf(building.bbl)} onClick={() => onChoose(building.bbl)}>
        <span>
          <span className="name">{formatAddress(building.address)}</span>
          <span className="note">
            {building.borough}. {countOf(building.unitsRes, "home", "homes")}
            {building.yearBuilt ? `, built ${building.yearBuilt}` : ""}
          </span>
          <span className="building-tags">
            {building.rgbStabilized && <TermTag term={PROGRAM_TERMS.stabilized} />}
            {building.isCityFinanced && <TermTag term={PROGRAM_TERMS.production} />}
          </span>
        </span>
        <span className="building-rent">
          {rent ? <span className="num figure">{rent}</span> : <span className="soft">Nothing listed</span>}
          {building.activeListingCount > 0 && (
            <Tag kind="accent" icon="key">
              {homesWords(building)}
            </Tag>
          )}
        </span>
      </button>
      <SaveIconButton building={{ ...building, address: formatAddress(building.address) }} />
    </li>
  );
}

interface BuildingListProps
  extends Pick<ResultStateProps, "isLoading" | "hasFailed" | "onRetry" | "onClear" | "emptyText"> {
  buildings: readonly BuildingSearchItem[] | null;
  total: number;
  page: number;
  onPageChange: (page: number) => void;
  onChoose: (bbl: string) => void;
}

export function BuildingList(props: BuildingListProps) {
  const { buildings, total, page, onPageChange, onChoose, ...state } = props;
  return (
    <ResultState {...state} count={buildings?.length ?? null} things="buildings">
      <ul className="building-rows">
        {buildings?.map((building) => (
          <BuildingRow key={building.bbl} building={building} onChoose={onChoose} />
        ))}
      </ul>
      <ListPager label="Pages of buildings" total={total} page={page} onChange={onPageChange} />
    </ResultState>
  );
}
