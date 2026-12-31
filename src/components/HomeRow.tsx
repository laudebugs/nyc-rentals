import { formatShortDay } from "../lib/days";
import { formatUsd } from "../lib/money";
import { Icon } from "./Icon";
import { Link } from "./Link";

export interface HomeSummary {
  address: string;
  area: string;
  /** Size, such as "1 bed, 666 sq ft". */
  size: string;
  /** Null when nobody is renting this home out. */
  rent: number | null;
  lastRent?: number;
  /** Null when the listing does not say. */
  opens: string | null;
}

interface HomeRowProps {
  home: HomeSummary;
  href: string;
  isChosen?: boolean;
  className?: string;
}

export function HomeRow({ home, href, isChosen = false, className = "" }: HomeRowProps) {
  return (
    <Link
      href={href}
      className={`row home-row ${isChosen ? "chosen" : ""} ${className}`}
      aria-current={isChosen || undefined}
    >
      <span className="thumb">
        <Icon name="building" size="large" />
      </span>
      <span>
        <span className="name">{home.address}</span>
        <span className="note">
          {home.area}. {home.size}
        </span>
      </span>
      <RentAndOpening home={home} />
    </Link>
  );
}

function RentAndOpening({ home }: { home: HomeSummary }) {
  if (home.rent === null) {
    return (
      <span>
        <span className="soft">Not for rent</span>
        {home.lastRent && <span className="note">Last asked {formatUsd(home.lastRent)}</span>}
      </span>
    );
  }
  return (
    <span>
      <span className="num figure">{formatUsd(home.rent)}</span>
      <span className="note">{home.opens ? `Opens ${formatShortDay(home.opens)}` : "Opening day not stated"}</span>
    </span>
  );
}
