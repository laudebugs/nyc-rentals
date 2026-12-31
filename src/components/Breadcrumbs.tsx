import { Fragment } from "react";
import { Icon } from "./Icon";
import { Link } from "./Link";

interface BreadcrumbsProps {
  label?: string;
  parents: readonly { label: string; href: string }[];
  current: string;
}

export function Breadcrumbs({ label = "Where you are", parents, current }: BreadcrumbsProps) {
  return (
    <nav aria-label={label} className="crumbs">
      {parents.map((parent) => (
        <Fragment key={parent.href}>
          <Link href={parent.href}>{parent.label}</Link>
          <Icon name="right" />
        </Fragment>
      ))}
      <span aria-current="page">{current}</span>
    </nav>
  );
}
