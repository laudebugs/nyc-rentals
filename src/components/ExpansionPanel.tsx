import type { ReactNode } from "react";
import { Icon } from "./Icon";

interface ExpansionPanelProps {
  title: string;
  /** The answer in short, so nobody has to open the panel for it. */
  summary?: string;
  startsOpen?: boolean;
  children: ReactNode;
}

export function ExpansionPanel({ title, summary, startsOpen = false, children }: ExpansionPanelProps) {
  return (
    <details open={startsOpen}>
      <summary>
        <Icon name="down" />
        {title}
        {summary && <span className="note">{summary}</span>}
      </summary>
      <div>{children}</div>
    </details>
  );
}
