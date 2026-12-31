import { formatUsd } from "../lib/money";
import { Icon } from "./Icon";

export type Pin =
  | { kind: "home"; notOpenYet?: boolean }
  | { kind: "rent"; rent: number; isChosen?: boolean; notOpenYet?: boolean }
  | { kind: "many"; count: number; isQuiet?: boolean }
  | { kind: "building"; isChosen?: boolean }
  | { kind: "stop"; mode: "subway" | "ferry" | "bike" }
  | { kind: "saved" };

/** "12K" for 12,345, because a group on the map has room for three or four letters. */
const shortCount = new Intl.NumberFormat("en-US", { notation: "compact" });

/**
 * A mark on the map. Shapes differ as well as colors: a tag with a point for a home to rent, a dot for one far out, a small square for a
 * building with nothing listed, and a round sign for a stop.
 */
export function MapPin({ pin }: { pin: Pin }) {
  switch (pin.kind) {
    case "rent":
      return (
        <span className={`map-pin rent ${pin.isChosen ? "chosen" : ""} ${pin.notOpenYet ? "later" : ""}`}>
          {pin.notOpenYet && <Icon name="clock" />}
          {formatUsd(pin.rent)}
        </span>
      );
    case "many":
      return <span className={`map-pin many ${pin.isQuiet ? "quiet" : ""}`}>{shortCount.format(pin.count)}</span>;
    case "building":
      return <span className={`map-pin building ${pin.isChosen ? "chosen" : ""}`} />;
    case "stop":
      return (
        <span className={`map-pin stop stop-${pin.mode}`}>
          {pin.mode === "subway" ? "A" : <Icon name={pin.mode} />}
        </span>
      );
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
