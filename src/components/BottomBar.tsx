import { Icon } from "./Icon";
import { Link } from "./Link";
import type { NavPage } from "./TopNav";

interface BottomBarProps {
  label: string;
  /** Five at most, so each one stays wide enough for a thumb. */
  pages: readonly NavPage[];
  currentHref: string;
}

/** The main pages, on a phone. */
export function BottomBar({ label, pages, currentHref }: BottomBarProps) {
  return (
    <nav aria-label={label} className="bottom">
      {pages.map((page) => (
        <Link key={page.href} href={page.href} aria-current={page.href === currentHref ? "page" : undefined}>
          <Icon name={page.icon} size="medium" />
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
