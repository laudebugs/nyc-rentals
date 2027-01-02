import { Button } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import { formatAddress } from "../../lib/address";
import type { BuildingSearchItem } from "../../shared/types";
import { rentWords } from "../explorer/rents";

interface ChosenBuildingProps {
  building: BuildingSearchItem;
  onShowDetails: () => void;
  onClose: () => void;
}

/** The building behind the pressed pin, for a phone, where the map hides the list. */
export function ChosenBuilding({ building, onShowDetails, onClose }: ChosenBuildingProps) {
  return (
    <section className="chosen-building" aria-label="Chosen building">
      <div>
        <span className="strong">{formatAddress(building.address)}</span>
        <span className="note">
          {building.unitsRes.toLocaleString("en-US")} homes. {rentWords(building) ?? "Nothing listed"}
        </span>
      </div>
      <Button onClick={onShowDetails}>Contact and details</Button>
      <IconButton kind="quiet" icon="close" label="Close" onClick={onClose} />
    </section>
  );
}
