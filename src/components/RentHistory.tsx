import { type KeyboardEvent, useState } from "react";
import { formatUsd } from "../lib/money";

interface RentHistoryProps {
  label: string;
  /** One rent for each year, oldest first, with no year left out. */
  rents: readonly number[];
  firstYear: number;
}

const GRID_STEP = 2000;
const STEP_BY_KEY: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };

/** The middle rent over the years. Point at a year, or use the arrow keys, to read it. */
export function RentHistory({ label, rents, firstYear }: RentHistoryProps) {
  const lastIndex = rents.length - 1;
  // Null follows the last year, also when the rents change.
  const [chosenYearIndex, setChosenYearIndex] = useState<number | null>(null);
  const yearIndex = Math.min(chosenYearIndex ?? lastIndex, lastIndex);
  const rent = rents[yearIndex] ?? 0;
  // The + 1 keeps the highest rent below the top edge.
  const axisTop = Math.ceil((Math.max(...rents) + 1) / 1000) * 1000;
  const leftPercent = (index: number) => (lastIndex > 0 ? (index / lastIndex) * 100 : 0);
  const topPercent = (amount: number) => 100 - (amount / axisTop) * 100;
  const gridRents = Array.from({ length: Math.floor((axisTop - 1) / GRID_STEP) }, (_, line) => (line + 1) * GRID_STEP);
  const path = rents
    .map(
      (amount, index) => `${index === 0 ? "M" : "L"}${leftPercent(index).toFixed(2)} ${topPercent(amount).toFixed(2)}`,
    )
    .join("");

  const moveByKey = (event: KeyboardEvent) => {
    const step = STEP_BY_KEY[event.key];
    let next: number;
    if (step) next = yearIndex + step;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = lastIndex;
    else return;
    event.preventDefault();
    setChosenYearIndex(Math.max(0, Math.min(lastIndex, next)));
  };

  return (
    <div>
      <div className="history-head">
        <span className="note">{label}</span>
        <span className="num">
          <span className="soft">{firstYear + yearIndex}</span> <span className="strong">{formatUsd(rent)}</span>
        </span>
      </div>
      <div
        className="history"
        role="slider"
        tabIndex={0}
        aria-label={`${label}, by year`}
        aria-valuemin={firstYear}
        aria-valuemax={firstYear + lastIndex}
        aria-valuenow={firstYear + yearIndex}
        aria-valuetext={`${firstYear + yearIndex}, ${formatUsd(rent)}`}
        onKeyDown={moveByKey}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const nearest = Math.round(((event.clientX - box.left) / box.width) * lastIndex);
          setChosenYearIndex(Math.max(0, Math.min(lastIndex, nearest)));
        }}
        onPointerLeave={() => setChosenYearIndex(null)}
      >
        {gridRents.map((amount) => (
          <span key={amount} className="line" style={{ top: `${topPercent(amount)}%` }} />
        ))}
        {gridRents.map((amount) => (
          <span key={amount} className="note num scale" style={{ top: `${topPercent(amount)}%` }}>
            ${amount / 1000}k
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={path} fill="none" stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="rule-at" style={{ left: `${leftPercent(yearIndex)}%` }} />
        <span className="dot-at" style={{ left: `${leftPercent(yearIndex)}%`, top: `${topPercent(rent)}%` }} />
      </div>
      <div className="note num ends">
        <span>{firstYear}</span>
        <span>{firstYear + lastIndex}</span>
      </div>
    </div>
  );
}
