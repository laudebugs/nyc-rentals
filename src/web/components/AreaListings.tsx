import { useState } from "react";
import { Link } from "../../components/Link";
import { formatShortDay } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import type { AreaListingItem, AreaListingsResponse } from "../../shared/types";
import { areaListingsQuery, type ExplorerSearch, formatBeds } from "../explorer/search";
import { formatAddress } from "../lib/address";
import { useJson } from "../lib/useJson";
import { ListPager, PAGE_SIZE, ResultState } from "./BuildingList";

function openingWords(listing: AreaListingItem, today: string): string {
  if (listing.moveOutDate && listing.moveOutDate > today) return `Tenant leaves ${formatShortDay(listing.moveOutDate)}`;
  if (listing.availableDate && listing.availableDate > today) return `Opens ${formatShortDay(listing.availableDate)}`;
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
          {formatAddress(listing.addressRaw)}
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
  const [today] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" }));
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
