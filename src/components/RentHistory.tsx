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
  const last = rents.length - 1;
  // Null follows the last year, also when the rents change.
  const [chosenIndex, setChosenIndex] = useState<number | null>(null);
  const index = Math.min(chosenIndex ?? last, last);
  const rent = rents[index] ?? 0;
  const top = Math.ceil((Math.max(...rents) + 1) / 1000) * 1000;
  const x = (at: number) => (last > 0 ? (at / last) * 100 : 0);
  const y = (amount: number) => 100 - (amount / top) * 100;
  const gridRents = Array.from({ length: Math.floor((top - 1) / GRID_STEP) }, (_, line) => (line + 1) * GRID_STEP);
  const path = rents.map((amount, at) => `${at === 0 ? "M" : "L"}${x(at).toFixed(2)} ${y(amount).toFixed(2)}`).join("");

  const moveByKey = (event: KeyboardEvent) => {
    const step = STEP_BY_KEY[event.key];
    let next: number;
    if (step) next = index + step;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    setChosenIndex(Math.max(0, Math.min(last, next)));
  };

  return (
    <div>
      <div className="history-head">
        <span className="note">{label}</span>
        <span className="num">
          <span className="soft">{firstYear + index}</span> <span className="strong">{formatUsd(rent)}</span>
        </span>
      </div>
      <div
        className="history"
        role="slider"
        tabIndex={0}
        aria-label={`${label}, by year`}
        aria-valuemin={firstYear}
        aria-valuemax={firstYear + last}
        aria-valuenow={firstYear + index}
        aria-valuetext={`${firstYear + index}, ${formatUsd(rent)}`}
        onKeyDown={moveByKey}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const nearest = Math.round(((event.clientX - box.left) / box.width) * last);
          setChosenIndex(Math.max(0, Math.min(last, nearest)));
        }}
        onPointerLeave={() => setChosenIndex(null)}
      >
        {gridRents.map((amount) => (
          <span key={amount} className="line" style={{ top: `${y(amount)}%` }} />
        ))}
        {gridRents.map((amount) => (
          <span key={amount} className="note num scale" style={{ top: `${y(amount)}%` }}>
            ${amount / 1000}k
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={path} fill="none" stroke="var(--ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="rule-at" style={{ left: `${x(index)}%` }} />
        <span className="dot-at" style={{ left: `${x(index)}%`, top: `${y(rent)}%` }} />
      </div>
      <div className="note num ends">
        <span>{firstYear}</span>
        <span>{firstYear + last}</span>
      </div>
    </div>
  );
}
