import { Button } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import { Link } from "../../components/Link";
import type { BuildingToSave } from "../../shared/saved-buildings";
import { removeSaved, saveBuilding, useShortlist } from "../state/useShortlist";
import { MoveInSelect } from "./MoveInSelect";

function useSaved(building: BuildingToSave) {
  const saved = useShortlist().buildings.find(({ bbl }) => bbl === building.bbl);
  const toggle = () => (saved ? removeSaved(building.bbl) : saveBuilding(building));
  return { saved, toggle };
}

/** Saves a building from its row in a list. */
export function SaveIconButton({ building }: { building: BuildingToSave }) {
  const { saved, toggle } = useSaved(building);
  return (
    <span className="save-mark">
      <IconButton
        kind="quiet"
        className="save"
        icon="bookmark"
        label={`Save ${building.address}`}
        data-saves={building.bbl}
        aria-pressed={saved !== undefined}
        onClick={toggle}
      />
    </span>
  );
}

/** Saves a building from its details, and then asks for the month to move in. */
export function SaveBuilding({ building }: { building: BuildingToSave }) {
  const { saved, toggle } = useSaved(building);
  return (
    <div className="save-building">
      <Button
        className="save"
        icon="bookmark"
        data-saves={building.bbl}
        aria-pressed={saved !== undefined}
        onClick={toggle}
      >
        {saved ? "Saved" : "Save"}
      </Button>
      {saved && (
        <>
          <MoveInSelect saved={saved} />
          <Link href="/saved">Saved buildings</Link>
        </>
      )}
    </div>
  );
}
