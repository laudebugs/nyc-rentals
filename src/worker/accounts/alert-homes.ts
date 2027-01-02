import { formatAddress } from "../../lib/address";
import { formatBeds } from "../../lib/beds";
import { type Day, formatShortDay } from "../../lib/days";
import { type AlertKind, MOST_ALERT_HOMES } from "../../shared/account-types";
import type { AffordableOpportunityItem, AreaListingItem } from "../../shared/types";
import { findOpportunities } from "../api/affordable";
import { findAreaHomes } from "../api/area-listings";
import { findHomesInBuildings, findListedHomes, type ListedHome } from "../api/search-buildings";

/** One home that an alert finds, in the words that the email and the page use. */
export interface FoundHome {
  /** Stays the same from day to day. */
  key: string;
  title: string;
  detail: string;
  /** A path of this app, or the address of another site. */
  href: string;
  rent: number | null;
  /** The day it came on the market, when the source is a listing of a known building. */
  firstSeen?: Day;
}

/**
 * An alert may start with `MOST_ALERT_HOMES`. Reading some more leaves room for growth: with a list cut off at the limit,
 * old homes would slide into it and look new.
 */
const MOST_READ = MOST_ALERT_HOMES * 4;
/** The filters that a home without a known building can answer. */
const AREA_FILTERS = new Set(["q", "borough", "minRent", "maxRent", "beds", "opens", "moveInMonth", "hasListings"]);

const sentence = (parts: readonly (string | false | null)[]) => parts.filter(Boolean).join(". ");

function opensWords(isNow: boolean, day: Day | null, today: Day): string | null {
  if (isNow || (day && day <= today)) return "Opens now";
  return day && `Opens ${formatShortDay(day)}`;
}

function fromListed(home: ListedHome, today: Day): FoundHome {
  const { listingKey, bbl, address, borough, unit, beds, rent, availableDate, isAvailableNow, firstSeen } = home;
  return {
    key: `listing:${listingKey}`,
    title: [formatAddress(address), unit && `#${unit.replace(/^#/, "")}`].filter(Boolean).join(" "),
    detail: sentence([beds !== null && formatBeds(beds), borough, opensWords(isAvailableNow, availableDate, today)]),
    href: `/buildings/${bbl}`,
    rent,
    firstSeen,
  };
}

function fromArea(home: AreaListingItem, today: Day): FoundHome {
  const { listingKey, addressRaw, borough, beds, rent, availableDate, availableImmediate, listingUrl } = home;
  return {
    key: `listing:${listingKey}`,
    title: addressRaw ? formatAddress(addressRaw) : (borough ?? "Somewhere in the city"),
    detail: sentence([
      beds !== null && formatBeds(beds),
      addressRaw && borough,
      opensWords(availableImmediate, availableDate, today),
    ]),
    href: listingUrl,
    rent,
  };
}

function fromOpportunity(opportunity: AffordableOpportunityItem): FoundHome {
  const { pathwayId, projectName, addressRaw, borough, lotteryEndDate, openNow, rentMin } = opportunity;
  const howToApply = lotteryEndDate
    ? `Apply by ${formatShortDay(lotteryEndDate)}`
    : openNow
      ? "Open now"
      : "Waiting list only";
  return {
    key: `affordable:${pathwayId}`,
    title: projectName ?? formatAddress(addressRaw),
    detail: sentence([borough, howToApply]),
    href: opportunity.lotteryUrl ?? "/affordable",
    rent: rentMin,
  };
}

interface AlertSearch {
  kind: AlertKind;
  query: string;
}

type Found = { ok: true; homes: FoundHome[] } | { ok: false; error: string };

/** Every home that an alert finds today. */
export async function findAlertHomes(
  db: D1Database,
  { kind, query }: AlertSearch,
  savedBbls: readonly string[],
  today: Day,
): Promise<Found> {
  const params = new URLSearchParams(query);
  if (kind === "saved") {
    const homes = await findHomesInBuildings(savedBbls, db, MOST_READ);
    return { ok: true, homes: homes.map((home) => fromListed(home, today)) };
  }
  if (kind === "affordable") {
    const found = await findOpportunities(params, db);
    return found.ok ? { ok: true, homes: found.opportunities.map(fromOpportunity) } : found;
  }
  const listed = await findListedHomes(params, db, MOST_READ);
  if (!listed.ok) return listed;
  const canAskAreas = [...params.keys()].every((name) => AREA_FILTERS.has(name));
  const areas = canAskAreas ? await findAreaHomes(params, db, MOST_READ - listed.homes.length) : [];
  return {
    ok: true,
    homes: [...listed.homes.map((home) => fromListed(home, today)), ...areas.map((home) => fromArea(home, today))],
  };
}
