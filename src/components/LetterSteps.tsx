import { Icon, type IconName } from "./Icon";

export interface LetterStep {
  label: string;
  when: string;
  state: "done" | "now" | "next";
}

const ICON_BY_STATE: Record<LetterStep["state"], IconName> = { done: "ok", now: "clock", next: "bell" };
const SPOKEN_STATE = { done: "Done: ", now: "Now: ", next: "Next: " } as const;

/** Where one letter stands. */
export function LetterSteps({ steps }: { steps: readonly LetterStep[] }) {
  return (
    <ol className="steps">
      {steps.map((step) => (
        <li key={step.label} className={step.state}>
          <span className={step.state === "done" ? "tag ok" : "tag"}>
            <Icon name={ICON_BY_STATE[step.state]} />
          </span>
          <span className={step.state === "now" ? "strong" : undefined}>
            <span className="sr">{SPOKEN_STATE[step.state]}</span>
            {step.label}
          </span>
          <span className="note num">{step.when}</span>
        </li>
      ))}
    </ol>
  );
}
