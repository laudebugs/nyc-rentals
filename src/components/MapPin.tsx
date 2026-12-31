import { formatUsd } from "../lib/money";
import { Icon } from "./Icon";

export type Pin =
  | { kind: "home"; notOpenYet?: boolean }
  | { kind: "rent"; rent: number; isChosen?: boolean; notOpenYet?: boolean }
  | { kind: "many"; count: number; isQuiet?: boolean }
  | { kind: "building"; isChosen?: boolean }
  | { kind: "saved" };

/** "12K" for 12,345, because a group on the map has room for three or four letters. */
const shortCount = new Intl.NumberFormat("en-US", { notation: "compact" });

/** A mark on the map. Shapes differ as well as colors: round for a home, square for a building. */
export function MapPin({ pin }: { pin: Pin }) {
  switch (pin.kind) {
    case "rent":
      return (
        <span className={`map-pin ${pin.isChosen ? "chosen" : ""} ${pin.notOpenYet ? "later" : ""}`}>
          {formatUsd(pin.rent)}
        </span>
      );
    case "many":
      return <span className={`map-pin many ${pin.isQuiet ? "quiet" : ""}`}>{shortCount.format(pin.count)}</span>;
    case "building":
      return <span className={`map-pin building ${pin.isChosen ? "chosen" : ""}`} />;
    case "saved":
      return (
        <span className="map-pin saved">
          <Icon name="bookmark" size="medium" />
        </span>
      );
    default:
      return <span className={`map-pin home ${pin.notOpenYet ? "later" : ""}`} />;
  }
}
