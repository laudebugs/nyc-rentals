interface BarListProps {
  bars: readonly { label: string; value: number }[];
}

/** Counts to compare, longest bar for the most. */
export function BarList({ bars }: BarListProps) {
  const most = Math.max(1, ...bars.map((bar) => bar.value));
  return (
    <dl>
      {bars.map((bar) => (
        <div key={bar.label} className="bar-row">
          <dt>{bar.label}</dt>
          <dd>
            <span className="fill" style={{ width: `${(bar.value / most) * 100}%` }} />
            <span className="num">{bar.value.toLocaleString("en-US")}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
