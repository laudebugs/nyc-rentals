import { type Fact, FactValue } from "./FactList";

/** The few facts that matter most, side by side. */
export function FactStrip({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="strip">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd>
            <FactValue value={fact.value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
