import { useState } from "react";
import { Link } from "../../components/Link";
import { formatAddress } from "../../lib/address";
import { formatBeds } from "../../lib/beds";
import { formatDay, formatShortDay } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import { todayInNewYork } from "../../lib/today";
import type { AreaListingItem, AreaListingsResponse } from "../../shared/types";
import { areaListingsQuery, type ExplorerSearch, PAGE_SIZE } from "../explorer/search";
import { useJson } from "../lib/useJson";
import { ListPager, ResultState } from "./ResultState";

const SITE_NAMES: Record<string, string> = {
  housinganywhere: "HousingAnywhere",
  leasebreak: "Leasebreak",
  "listings-project": "Listings Project",
  propertyclub: "PropertyClub",
  renthop: "RentHop",
  roomly: "Roomly",
  sabbaticalhomes: "SabbaticalHomes",
  spareroom: "SpareRoom",
  yiddit: "Yiddit",
};
/** After this many days, "open now" may no longer be true. */
const FRESH_DAYS = 60;

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** The address, or what else is known when the listing names no place. */
function titleOf({ addressRaw, beds, platformId }: AreaListingItem): string {
  if (addressRaw?.trim()) return formatAddress(addressRaw);
  const size = beds === null ? "A home" : formatBeds(beds);
  return `${size} on ${SITE_NAMES[platformId] ?? "another site"}, area not stated`;
}

function openingWords(listing: AreaListingItem, today: string): string {
  if (listing.moveOutDate && listing.moveOutDate > today) return `Tenant leaves ${formatShortDay(listing.moveOutDate)}`;
  if (listing.availableDate && listing.availableDate > today) return `Opens ${formatShortDay(listing.availableDate)}`;
  if (listing.availableDate && daysBetween(listing.availableDate, today) > FRESH_DAYS) {
    return `Listed as open since ${formatDay(listing.availableDate)}`;
  }
  return listing.availableImmediate || listing.availableDate ? "Open now" : "Opening day not stated";
}

function sizeWords({ beds, baths, sqft }: AreaListingItem): string {
  const parts = [
    beds !== null && formatBeds(beds),
    baths !== null && `${baths} ${baths === 1 ? "bath" : "baths"}`,
    sqft && `${sqft.toLocaleString("en-US")} sq ft`,
  ];
  return parts.filter(Boolean).join(", ") || "Size not stated";
}

function ListingRow({ listing, today }: { listing: AreaListingItem; today: string }) {
  return (
    <li className="building-row area-row">
      <span>
        <Link href={listing.listingUrl} className="name">
          {titleOf(listing)}
        </Link>
        <span className="note">
          {listing.borough ? `${listing.borough}. ` : ""}
          {sizeWords(listing)}
        </span>
        {listing.feesAsStated && <span className="note">Fees: {listing.feesAsStated}</span>}
      </span>
      <span className="building-rent">
        <span className="num figure">{listing.rent === null ? "Rent not stated" : formatUsd(listing.rent)}</span>
        <span className="note">{openingWords(listing, today)}</span>
      </span>
    </li>
  );
}

/** Homes whose listing names no building that city records know, so the map cannot place them. */
export function AreaListings({ search, onClear }: { search: ExplorerSearch; onClear: () => void }) {
  const query = areaListingsQuery(search).toString();
  // The page belongs to one search: another search starts at the first page.
  const [turned, setTurned] = useState({ query, page: 1 });
  const page = turned.query === query ? turned.page : 1;
  const { data, isLoading, hasFailed, retry } = useJson<AreaListingsResponse>(
    `/api/listings/area?${query}&limit=${PAGE_SIZE}&offset=${(page - 1) * PAGE_SIZE}`,
  );
  const [today] = useState(() => todayInNewYork());
  return (
    <>
      <p className="note">
        These homes name a street or an area, but no building we can place, so they are not on the map. Bedrooms, rent,
        borough and opening day filter them.
      </p>
      <ResultState
        isLoading={isLoading}
        hasFailed={hasFailed}
        onRetry={retry}
        onClear={onClear}
        count={data?.total ?? null}
        things="listings"
        emptyText="No listing without a building passes these filters."
      >
        <ul className="building-rows">
          {data?.listings.map((listing) => (
            <ListingRow key={listing.listingKey} listing={listing} today={today} />
          ))}
        </ul>
        <ListPager
          label="Pages of listings"
          total={data?.total ?? 0}
          page={page}
          onChange={(next) => setTurned({ query, page: next })}
        />
      </ResultState>
    </>
  );
}
