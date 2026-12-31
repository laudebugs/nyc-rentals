import type { ReactNode } from "react";

/** A heading on a line, with a count or a link at its end. */
export function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="head">
      <h3>{title}</h3>
      {children}
    </div>
  );
}
