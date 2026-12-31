import type { ReactNode } from "react";

interface ChoiceWordsProps {
  label: string;
  /** Drawn in the place of the label, such as the sign of a train line. Screen readers still read the label. */
  look?: ReactNode;
}

export function ChoiceWords({ label, look }: ChoiceWordsProps) {
  if (!look) return label;
  return (
    <>
      <span className="sr">{label}</span>
      <span className="look" aria-hidden="true">
        {look}
      </span>
    </>
  );
}
