import { Icon } from "./Icon";

export interface Check {
  /** `ask` is a question for the manager, not a fault. */
  result: "ok" | "ask" | "warn";
  title: string;
  note: string;
}

const RESULT_CLASS = { ok: "tag ok", ask: "tag", warn: "tag warn" } as const;

/** What to look at before applying for a home. */
export function CheckList({ checks }: { checks: readonly Check[] }) {
  return (
    <ul className="plain-list">
      {checks.map((check) => (
        <li key={check.title} className="check">
          <span className={RESULT_CLASS[check.result]}>
            <Icon name={check.result} />
          </span>
          <span>
            <span className="strong">{check.title}</span>
            <span className="note">{check.note}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
