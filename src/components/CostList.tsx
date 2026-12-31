import { formatUsd } from "../lib/money";

interface CostListProps {
  costs: readonly { label: string; amount: number }[];
  totalLabel: string;
  /** What the total leaves out, such as a fee nobody stated. */
  missingNote?: string;
}

/** What it costs to move in. The list adds up its own rows. */
export function CostList({ costs, totalLabel, missingNote }: CostListProps) {
  const total = costs.reduce((sum, cost) => sum + cost.amount, 0);
  return (
    <>
      <dl>
        {costs.map((cost) => (
          <div key={cost.label} className="kv">
            <dt>{cost.label}</dt>
            <dd>{formatUsd(cost.amount)}</dd>
          </div>
        ))}
        <div className="kv total">
          <dt className="strong">{totalLabel}</dt>
          <dd>{formatUsd(total)}</dd>
        </div>
      </dl>
      {missingNote && <p className="note after-list">{missingNote}</p>}
    </>
  );
}
