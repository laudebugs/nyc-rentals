import { familyOf, type SubwayLine } from "../lib/subway";

/** The round signs of the lines that stop at a station, in the colors that riders know. */
export function SubwayLines({ lines }: { lines: readonly SubwayLine[] }) {
  const label = lines.length === 1 ? `Line ${lines[0]}` : `Lines ${lines.join(", ")}`;
  return (
    <span className="bullets" role="img" aria-label={label}>
      {lines.map((line) => (
        <span key={line} className={`bullet bullet-${familyOf(line)}`}>
          {line}
        </span>
      ))}
    </span>
  );
}
