import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  /** Says why it is empty. */
  children: ReactNode;
  /** The smallest way out comes first. */
  actions?: ReactNode;
}

export function EmptyState({ title, children, actions }: EmptyStateProps) {
  return (
    <div className="card empty">
      <h3>{title}</h3>
      <p className="soft">{children}</p>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}
