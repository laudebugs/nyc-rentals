import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import { SectionHead } from "../../components/SectionHead";
import { Tag } from "../../components/Tag";
import { formatUsd } from "../../lib/money";
import type { BuildingDetailResponse, BuildingListingItem, RentBenchmarkItem } from "../../shared/types";
import { canAskManager } from "../building/contact";
import { compareWithLimit, describeOpening } from "../building/rents";
import { formatBeds } from "../explorer/search";
import { countOf } from "../lib/count";
import { todayInNewYork } from "../lib/today";
import { TermNote } from "../terms/TermNote";
import { TermTag } from "../terms/TermTag";
import { RENTING_TERMS, type Term } from "../terms/terms";

const LISTERS: Readonly<Record<string, Term>> = {
  broker: RENTING_TERMS.broker,
  manager: RENTING_TERMS.manager,
  owner: RENTING_TERMS.owner,
};

function describeSize({ beds, baths, sqft }: BuildingListingItem): string {
  const parts = [
    beds === null ? "Size not stated" : formatBeds(beds),
    baths !== null && countOf(baths, "bath", "baths"),
    sqft !== null && countOf(sqft, "sq ft", "sq ft"),
  ];
  return parts.filter(Boolean).join(", ");
}

interface HomeProps {
  home: BuildingListingItem;
  voucherLimits: RentBenchmarkItem | null;
  onAsk: (listingKey: string) => void;
}

function Home({ home, voucherLimits, onAsk }: HomeProps) {
  const { listingKey, listingUrl, unit, rent, beds, listerName, listerRole, feesAsStated, applyUrl } = home;
  const name = unit ? `Apt ${unit}` : "Home, number not stated";
  const lister = LISTERS[listerRole];
  const limitWords = compareWithLimit(rent, beds, voucherLimits);
  return (
    <li className="building-row area-row">
      <span>
        <Link href={listingUrl} className="name">
          {name}
        </Link>
        <span className="note">
          {describeSize(home)}. {describeOpening(home, todayInNewYork())}
        </span>
        {lister ? <TermTag term={lister} /> : <Tag icon="ask">Lister’s role not stated</Tag>}
        {listerName && <span className="note">{listerName}</span>}
        {feesAsStated && <span className="note">Fees as stated: {feesAsStated}</span>}
        {applyUrl && applyUrl !== listingUrl && <Link href={applyUrl}>Apply on their site</Link>}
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
  if (min === max) return `We have seen homes here ask ${formatUsd(min)}.`;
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
  const seenWords = rentsSeen(detail);
  return (
    <section>
      <SectionHead title={listings.length === 0 ? "No home listed now" : "Homes to rent"}>
        {listings.length > 0 && (
          <span className="label-row">
            <span className="num strong">{listings.length}</span>
            <TermNote about="Who listed a home" terms={Object.values(LISTERS)} />
          </span>
        )}
      </SectionHead>
      <ul className="building-rows">
        {listings.map((home) => (
          <Home key={home.listingKey} home={home} voucherLimits={benchmarks.hudZipSafmr} onAsk={onAsk} />
        ))}
      </ul>
      {listings.length === 0 && canAskManager(detail) && (
        <p>You can still ask what opens soon. Many homes are rented before they are listed.</p>
      )}
      {seenWords && <p className="note">{seenWords}</p>}
    </section>
  );
}
