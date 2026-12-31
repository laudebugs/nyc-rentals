export type TransitKey = "A C E" | "N Q R W" | "Ferry" | "Bus" | "Commuter rail";

interface TransitLine {
  label: TransitKey;
  /** The name of a color in tokens.css. */
  color: string;
  width: number;
  dash?: string;
  hasTicks?: boolean;
}

const TRANSIT: readonly TransitLine[] = [
  { label: "A C E", color: "line-ace", width: 4 },
  { label: "N Q R W", color: "line-nqrw", width: 4 },
  { label: "Ferry", color: "mode-ferry", width: 4, dash: "0.1 7" },
  { label: "Bus", color: "mode-bus", width: 2 },
  { label: "Commuter rail", color: "mode-rail", width: 2, hasTicks: true },
];

/** What the lines on the map mean. Each kind also differs in its pattern. */
export function MapKey({ show }: { show: readonly TransitKey[] }) {
  return (
    <div className="map-key">
      {TRANSIT.filter((mode) => show.includes(mode.label)).map((mode) => (
        <span key={mode.label}>
          <svg width="34" height="8" aria-hidden="true">
            <path
              d={mode.hasTicks ? "M2 4H32M6 0V8M14 0V8M22 0V8M30 0V8" : "M2 4H32"}
              stroke={`var(--${mode.color})`}
              strokeWidth={mode.width}
              strokeDasharray={mode.dash}
              strokeLinecap={mode.dash ? "round" : "butt"}
            />
          </svg>
          {mode.label}
        </span>
      ))}
    </div>
  );
}
