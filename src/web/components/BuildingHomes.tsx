import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import { SectionHead } from "../../components/SectionHead";
import { Tag } from "../../components/Tag";
import { formatUsd } from "../../lib/money";
import type { BuildingDetailResponse, BuildingListingItem, RentBenchmarkItem } from "../../shared/types";
import { compareWithLimit, describeOpening } from "../building/rents";
import { formatBeds } from "../explorer/search";
import { canAskManager } from "./BuildingContact";

const LISTER_WORDS: Readonly<Record<string, string>> = {
  broker: "Broker listing",
  manager: "Listed by the manager",
  owner: "Listed by the owner",
};

const countOf = (count: number, unit: string) => `${count.toLocaleString("en-US")} ${unit}`;

function describeSize({ beds, baths, sqft }: BuildingListingItem): string {
  const parts = [
    beds === null ? "Size not stated" : formatBeds(beds),
    baths !== null && countOf(baths, baths === 1 ? "bath" : "baths"),
    sqft !== null && countOf(sqft, "sq ft"),
  ];
  return parts.filter(Boolean).join(", ");
}

interface HomeProps {
  home: BuildingListingItem;
  voucherLimits: RentBenchmarkItem | null;
  onAsk: (listingKey: string) => void;
}

function Home({ home, voucherLimits, onAsk }: HomeProps) {
  const { listingKey, listingUrl, unit, rent, beds, listerName, listerRole, feesAsStated } = home;
  const name = unit ? `Apt ${unit}` : "Home, number not stated";
  const limitWords = compareWithLimit(rent, beds, voucherLimits);
  return (
    <li className="building-row area-row">
      <span>
        <Link href={listingUrl} className="name">
          {name}
        </Link>
        <span className="note">
          {describeSize(home)}. {describeOpening(home)}
        </span>
        <Tag>{LISTER_WORDS[listerRole] ?? "Lister’s role not stated"}</Tag>
        {listerName && <span className="note">{listerName}</span>}
        {feesAsStated && <span className="note">Fees as stated: {feesAsStated}</span>}
        {limitWords && <span className="note">{limitWords}</span>}
      </span>
      <span className="building-rent">
        <span className="num figure">{rent === null ? "Rent not stated" : formatUsd(rent)}</span>
        <Button kind="text" aria-label={`Ask about ${name}`} onClick={() => onAsk(listingKey)}>
          Ask
        </Button>
      </span>
    </li>
  );
}

function rentsSeen({ observedRent }: BuildingDetailResponse): string | null {
  if (!observedRent || observedRent.min === null || observedRent.max === null) return null;
  const { min, median, max, listingCount } = observedRent;
  if (listingCount < 2 || min === max) return `We have seen homes here ask ${formatUsd(min)}.`;
  const middle = median === null ? "" : `, with ${formatUsd(median)} in the middle`;
  return `We have seen ${listingCount} homes here ask ${formatUsd(min)} to ${formatUsd(max)}${middle}.`;
}

/** The homes to rent now or soon, and what homes here have asked. */
export function BuildingHomes({
  detail,
  onAsk,
}: {
  detail: BuildingDetailResponse;
  onAsk: (listingKey: string) => void;
}) {
  const { listings, benchmarks } = detail;
  return (
    <section>
      <SectionHead title={listings.length === 0 ? "No home listed now" : "Homes to rent"}>
        {listings.length > 0 && <span className="num strong">{listings.length}</span>}
      </SectionHead>
      <ul className="building-rows">
        {listings.map((home) => (
          <Home key={home.listingKey} home={home} voucherLimits={benchmarks.hudZipSafmr} onAsk={onAsk} />
        ))}
      </ul>
      {listings.length === 0 && canAskManager(detail) && (
        <p>You can still ask what opens soon. Many homes are rented before they are listed.</p>
      )}
      {rentsSeen(detail) && <p className="note">{rentsSeen(detail)}</p>}
    </section>
  );
}
