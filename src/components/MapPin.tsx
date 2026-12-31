import { formatUsd } from "../lib/money";
import { Icon } from "./Icon";

export type MapPinKind =
  | { kind: "home" }
  | { kind: "rent"; rent: number; isChosen?: boolean }
  | { kind: "many"; count: number }
  | { kind: "building" }
  | { kind: "saved" };

/** A mark on the map. Shapes differ as well as colors: round for a home, square for a building. */
export function MapPin({ pin }: { pin: MapPinKind }) {
  switch (pin.kind) {
    case "rent":
      return <span className={pin.isChosen ? "map-pin chosen" : "map-pin"}>{formatUsd(pin.rent)}</span>;
    case "many":
      return <span className="map-pin many">{pin.count}</span>;
    case "saved":
      return (
        <span className="map-pin saved">
          <Icon name="bookmark" size="medium" />
        </span>
      );
    default:
      return <span className={`map-pin ${pin.kind}`} />;
  }
}
