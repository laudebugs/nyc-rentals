import { type Day, firstOfMonth, formatMonth } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import type { BuildingListingItem } from "../../shared/types";
import { formatBeds } from "../explorer/search";

const MONTHS_AHEAD = 12;

export interface Inquiry {
  address: string;
  /** Null asks about any home that opens. */
  home: BuildingListingItem | null;
  /** Null when any size will do. */
  beds: number | null;
  /** The first day of the month to move in. */
  moveIn: Day;
  name: string;
}

/** The months to choose from, starting with the next one. */
export const moveInMonths = (today: Day): Day[] =>
  Array.from({ length: MONTHS_AHEAD }, (_, index) => firstOfMonth(today, index + 1));

/** "88 Leonard Street" of "88 Leonard Street, Apt 300". */
const streetOf = (home: BuildingListingItem): string | null => home.addressRaw?.split(",")[0]?.trim() || null;

/** The streets that listers use for a building the city knows by another number, such as one on a corner. */
export function otherStreets(address: string, homes: readonly BuildingListingItem[]): string[] {
  const houseNumber = (street: string) => street.split(" ")[0];
  const streets = homes.map(streetOf).filter((street) => street !== null);
  return [...new Set(streets)].filter((street) => houseNumber(street) !== houseNumber(address));
}

/** "Apt 12B, 1 bed, $3,200", with only the parts that the listing states. */
export function describeHome({ unit, beds, rent }: BuildingListingItem): string {
  const parts = [unit && `Apt ${unit}`, beds !== null && formatBeds(beds), rent !== null && formatUsd(rent)];
  return parts.filter(Boolean).join(", ") || "Home with no details";
}

export const writeSubject = ({ address, home }: Inquiry): string =>
  home ? `${streetOf(home) ?? address}: ${describeHome(home)}` : `Homes to rent at ${address}`;

export function writeMessage(inquiry: Inquiry): string {
  const { address, home, beds, moveIn, name } = inquiry;
  const month = formatMonth(moveIn);
  const size = beds === null ? "a home" : `a home (${formatBeds(beds).toLowerCase()})`;
  const question = home
    ? `Is this home still for rent: ${streetOf(home) ?? address}, ${describeHome(home)}? I would like to move in around ${month}.`
    : `I am looking for ${size} at ${address}, to move in around ${month}. Is one for rent now, or opening soon?`;
  const facts = "Please tell me the monthly rent, every fee, and what you need from people who apply.";
  return ["Hello,", question, facts, `Thank you${name.trim() ? `,\n${name.trim()}` : "."}`].join("\n\n");
}

/** Opens the person's own email app with the message written. Email wants its own line ends. */
export function mailtoHref(email: string, subject: string, message: string): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message.replaceAll("\n", "\r\n"))}`;
}

/** Opens the person's own messages app with the message written. */
export const smsHref = (phoneLink: string, message: string): string =>
  `${phoneLink.replace(/^tel:/, "sms:").replace(/,.*$/, "")}?&body=${encodeURIComponent(message)}`;
