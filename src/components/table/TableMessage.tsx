import type { ReactNode } from "react";

interface TableMessageProps {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

/** Takes the place of the rows: none match, they did not load, or there are none yet. */
export function TableMessage({ title, children, action }: TableMessageProps) {
  return (
    <div className="tb-message">
      <h3>{title}</h3>
      <p className="soft">{children}</p>
      {action}
    </div>
  );
}
