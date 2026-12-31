import type { ReactNode } from "react";
import { Count } from "./Count";
import type { IconName } from "./Icon";
import { Link } from "./Link";
import { Logo } from "./Logo";

export interface NavPage {
  label: string;
  href: string;
  /** Drawn on a phone only. */
  icon: IconName;
  count?: number;
}

interface TopNavProps {
  label: string;
  pages: readonly NavPage[];
  currentHref: string;
  /** Goes at the end: the theme and the account. */
  children?: ReactNode;
}

/** The main pages, on a wide screen. On a phone only the name and `children` stay, and the BottomBar has the pages. */
export function TopNav({ label, pages, currentHref, children }: TopNavProps) {
  return (
    <nav aria-label={label} className="top-nav">
      <strong>
        <Logo />
        NYC Rentals
      </strong>
      <div className="tabs">
        {pages.map((page) => (
          <Link key={page.href} href={page.href} aria-current={page.href === currentHref ? "page" : undefined}>
            {page.label}
            {page.count !== undefined && <Count value={page.count} />}
          </Link>
        ))}
      </div>
      {children}
    </nav>
  );
}
