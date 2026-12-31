import type { ReactNode } from "react";

interface PageHeadProps {
  title: string;
  summary?: string;
  /** Goes above the title. */
  breadcrumbs?: ReactNode;
  actions?: ReactNode;
}

export function PageHead({ title, summary, breadcrumbs, actions }: PageHeadProps) {
  return (
    <header className="page-head">
      <div>
        {breadcrumbs}
        <h1>{title}</h1>
        {summary && <p className="soft">{summary}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}
