export interface Fact {
  label: string;
  /** Null when nobody gave the value, which the list says in words. */
  value: string | null;
  note?: string;
}

/** Facts one below the other. */
export function FactList({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl>
      {facts.map((fact) => (
        <div key={fact.label} className="kv">
          <dt>{fact.label}</dt>
          <dd>
            <FactValue value={fact.value} />
            {fact.note && <span className="note">{fact.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A value, or "Not stated" in quieter type. */
export function FactValue({ value }: { value: string | null }) {
  return value ?? <span className="soft unknown">Not stated</span>;
}
