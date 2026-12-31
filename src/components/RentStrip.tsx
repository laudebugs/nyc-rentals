import { formatUsd } from "../lib/money";

interface RentStripProps {
  /** The rent of every similar home for rent. */
  rents: readonly number[];
  thisRent: number;
  /** Such as "1 bed in Midtown West". */
  groupName: string;
}

const AXIS_STEP = 200;

function middleOf(rents: readonly number[]): number {
  const sorted = [...rents].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  const upper = sorted[half] ?? 0;
  return sorted.length % 2 === 1 ? upper : Math.round(((sorted[half - 1] ?? upper) + upper) / 2);
}

function compareWithMiddle(rent: number, middle: number): string {
  if (rent === middle) return "is the middle one";
  return rent < middle ? "is below the middle one" : "is above the middle one";
}

/** Where one rent stands among similar homes. Each line is one home. */
export function RentStrip({ rents, thisRent, groupName }: RentStripProps) {
  if (rents.length === 0) return <p className="soft">No similar homes are for rent, so there is nothing to compare.</p>;
  const all = [...rents, thisRent];
  const lowest = Math.min(...all);
  const highest = Math.max(...all);
  const start = Math.floor(lowest / AXIS_STEP) * AXIS_STEP - AXIS_STEP;
  const end = Math.ceil(highest / AXIS_STEP) * AXIS_STEP + AXIS_STEP;
  const left = (rent: number) => `${((rent - start) / (end - start)) * 100}%`;
  const middle = middleOf(rents);
  // The words go on the side with more room, so they never leave the strip.
  const isPastHalf = thisRent > (start + end) / 2;
  const summary =
    `${rents.length} rents for ${groupName}, from ${formatUsd(Math.min(...rents))} to ${formatUsd(Math.max(...rents))}. ` +
    `This home, at ${formatUsd(thisRent)}, ${compareWithMiddle(thisRent, middle)}, ${formatUsd(middle)}.`;
  // Two homes can ask the same rent, so its place in the list is part of the key.
  const marks = rents.map((rent, index) => ({ rent, key: `${index}-${rent}` }));
  return (
    <div className="rent-strip" role="img" aria-label={summary}>
      <span className="axis" />
      {marks.map(({ rent, key }) => (
        <span key={key} className="rent" style={{ left: left(rent) }} />
      ))}
      <span className="this" style={{ left: left(thisRent) }} />
      <span className={`strong num this-label ${isPastHalf ? "before" : ""}`} style={{ left: left(thisRent) }}>
        This home {formatUsd(thisRent)}
      </span>
      <span className="note num middle" style={{ left: left(middle) }}>
        Middle {formatUsd(middle)}
      </span>
      <span className="note num low">{formatUsd(start)}</span>
      <span className="note num high">{formatUsd(end)}</span>
    </div>
  );
}
