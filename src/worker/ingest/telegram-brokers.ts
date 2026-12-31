import { boroughForZip, type IngestedListing } from "./listing-sync";
import { parseMoney } from "./operator-utils";
import type { PipelineExecutionContext, PipelineExecutionResult, PipelineHandler } from "./pipeline-helpers";
import {
  fetchTelegramPosts,
  syncTelegramListings,
  type TelegramListingSource,
  type TelegramPost,
} from "./telegram-utils";

/** Neighbourhoods that @BrokerIrina names on their own, instead of a cross-street. */
const IRINA_NEIGHBOURHOODS = new Set(["bensonhurst", "manhattan beach"]);
const STREET_WORDS: Record<string, string> = {
  ave: "Ave",
  avenue: "Ave",
  st: "St",
  street: "St",
  pkwy: "Pkwy",
  parkway: "Pkwy",
  hwy: "Hwy",
  highway: "Hwy",
  blvd: "Blvd",
  boulevard: "Blvd",
  pl: "Pl",
  ter: "Ter",
  rd: "Rd",
  dr: "Dr",
};

function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 10 && lastTwo <= 20) return `${n}th`;
  const suffixByLastDigit: Record<number, string> = { 1: "st", 2: "nd", 3: "rd" };
  return `${n}${suffixByLastDigit[n % 10] ?? "th"}`;
}

function titleWord(word: string): string {
  if (word.length === 1) return word.toUpperCase();
  if (word.startsWith("mc") && word.length > 2) return `Mc${word.charAt(2).toUpperCase()}${word.slice(3)}`;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** "e 29" -> "E 29th St"; "ocean pkwy" -> "Ocean Pkwy"; a bare street name such as "emmons" gets "Ave". */
function normaliseStreet(part: string): string {
  const lower = part.trim().toLowerCase().replace(/\.$/, "");
  const directional = lower.match(/^([ewns])\s+(\d+)$/);
  if (directional?.[1] && directional[2]) {
    return `${directional[1].toUpperCase()} ${ordinal(Number(directional[2]))} St`;
  }
  const words = lower.split(/\s+/).filter(Boolean);
  const street = words.map((word) => STREET_WORDS[word] ?? (/^\d+(st|nd|rd|th)$/.test(word) ? word : titleWord(word)));
  const isBareName = words.length === 1 && !/\d/.test(lower);
  return isBareName ? `${street.join(" ")} Ave` : street.join(" ");
}

function normaliseIrinaLocation(location: string): string {
  const cleaned = location
    .trim()
    .replace(/^,+|,+$/g, "")
    .trim();
  const lower = cleaned.toLowerCase();
  if (IRINA_NEIGHBOURHOODS.has(lower)) return lower.split(/\s+/).map(titleWord).join(" ");
  return cleaned
    .split(/\s+and\s+/i)
    .map(normaliseStreet)
    .join(" and ");
}

/**
 * What a post says comes with the rent, such as "Bills are included" or "With parking and terrace". `listings` has no
 * amenity column, so this goes into `fees_as_stated`, the free-text "what the rent covers" field, as the research
 * corpus does. Only "bills are included" is cut from the line, because it sits after the rent.
 */
function readIrinaRentNote(line: string): { note: string | null; lineWithoutNote: string } {
  if (/bills are included/i.test(line)) {
    return { note: "Bills are included", lineWithoutNote: line.replace(/,?\s*bills are included\s*$/i, "") };
  }
  const withMatch = line.match(/\bwith\s+(.+?)(?=\s+on\s+|\s*$)/i);
  const amenities = withMatch?.[1]?.trim().replace(/,+$/, "").replace(/,\s*/g, " and ");
  const lowerLevel = /,\s*lower level\s*,/i.test(line) ? "Lower level" : null;
  return { note: amenities ? `With ${amenities}` : lowerLevel, lineWithoutNote: line };
}

/**
 * Reads a post from @BrokerIrina, such as "3 bedroom, 1.5 bathroom on Emmons, $2500". Every post is in Brooklyn and
 * names a cross-street, never a house number. Returns null for a post without a location.
 */
function parseBrokerIrinaPost(post: TelegramPost): IngestedListing | null {
  if (!post.text) return null;
  const { note, lineWithoutNote: rest } = readIrinaRentNote(post.text.replace(/\s+/g, " ").trim());
  const rentMatch = rest.match(/(?:,?\s*for)?\s*\$\s*([\d,]+)(?:\s*\/\s*month)?\s*\.?\s*$/);
  const body = rentMatch ? rest.slice(0, rentMatch.index).trim().replace(/,$/, "").trim() : rest;
  const bedsMatch = /^room\b/i.test(body) ? null : body.match(/(\d+)\s*bedroom/i);
  const bathsMatch = body.match(/(\d+(?:\.\d+)?)\s*bathroom/i);
  // The location follows the last "on" or "in", or else the last comma.
  const onOrIn = [...body.matchAll(/\b(?:on|in)\s+(.+)$/gi)].at(-1)?.[1];
  const location = onOrIn ?? (body.includes(",") ? body.split(",").at(-1) : undefined);
  if (!location?.trim()) return null;
  return {
    platformListingId: post.id,
    listingUrl: post.url,
    addressRaw: `${normaliseIrinaLocation(location)}, Brooklyn`,
    borough: "Brooklyn",
    rent: rentMatch?.[1] ? parseMoney(rentMatch[1]) : null,
    beds: bedsMatch?.[1] ? Number(bedsMatch[1]) : null,
    baths: bathsMatch?.[1] ? Number(bathsMatch[1]) : null,
    dateListed: post.postedOn,
    listerName: "Irina",
    feesAsStated: note,
  };
}

/** "McDonald avenue/Avenue P" -> "McDonald Ave & Avenue P". A lettered avenue keeps "Avenue". */
function normaliseCrossStreets(raw: string): string {
  return raw
    .split("/")
    .map((part) => {
      const words = part.trim().split(/\s+/).filter(Boolean);
      return words
        .map((word, i) => {
          const lower = word.toLowerCase().replace(/\.$/, "");
          if (lower === "avenue" || lower === "ave") return words[i + 1]?.length === 1 ? "Avenue" : "Ave";
          return STREET_WORDS[lower] ?? titleWord(lower);
        })
        .join(" ");
    })
    .join(" & ");
}

/** "+1(646)509-80-90" -> "+1 (646) 509-80-90", keeping the source's grouping of the local number. */
function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11 || !digits.startsWith("1")) return raw.trim();
  const local = raw.match(/(\d{3}-\d{2}-\d{2})\s*$/)?.[1] ?? `${digits.slice(4, 7)}-${digits.slice(7)}`;
  return `+1 (${digits.slice(1, 4)}) ${local}`;
}

function readAptRent(text: string): { rent: number | null; fees: string | null } {
  // Example: "💸$1850+bills(electricity,gas-heat)"
  const match = text.match(/\$\s*([\d,]+)\s*(\+\s*bills\s*\(([^)]+)\))?/i);
  if (!match?.[1]) return { rent: null, fees: null };
  const fees = match[3] ? `$${match[1]} + bills (${match[3].trim().replace(/,\s*/g, ", ")})` : null;
  return { rent: parseMoney(match[1]), fees };
}

/**
 * Reads a bilingual post from @aptforrentNY, whose lines start with emoji: 🏠 size ("1 Бедрум"), 📍 cross-streets,
 * "район <neighbourhood> ZIP <zip>", 💸 rent, and the broker's phone. Returns null for a post without a 📍 line.
 */
function parseAptForRentNyPost(post: TelegramPost): IngestedListing | null {
  const text = post.text;
  if (!text) return null;
  const locationLine = text.split("\n").find((line) => line.includes("📍"));
  const street = locationLine
    ?.split("📍")[1]
    ?.trim()
    .replace(/^(адрес|address)\s*:?\s*/i, "")
    .trim();
  if (!street) return null;

  const beds =
    text.match(/(\d+)\s*(?:Бедрум|бедрум|Bedroom|bedroom|BR\b)/)?.[1] ?? text.match(/#\s*(\d+)\s*bedroom/i)?.[1];
  const baths = text.match(/(\d+(?:\.\d+)?)\s*bathroom/i)?.[1];
  const neighbourhood = text.match(/район\s+([A-Za-z][A-Za-z ]*?)(?:\s+ZIP|\s*$)/m)?.[1]?.trim();
  const zip = text.match(/ZIP\s*(\d{5})/i)?.[1] ?? null;
  const borough = zip ? boroughForZip(zip) : null;
  const phone = text.match(/\+1[\d\s()-]{10,}/)?.[0];
  const brokerName = text.match(/Licensed RE\s+([A-Za-z]+)/)?.[1] ?? null;
  const { rent, fees } = readAptRent(text);
  const addressParts = [normaliseCrossStreets(street), neighbourhood?.split(/\s+/).map(titleWord).join(" "), borough];

  return {
    platformListingId: post.id,
    listingUrl: post.url,
    addressRaw: addressParts.filter(Boolean).join(", "),
    zipHint: zip,
    borough,
    rent,
    beds: beds ? Number(beds) : null,
    baths: baths ? Number(baths) : null,
    dateListed: post.postedOn,
    // "свободна к заселению" means "free to move in".
    availableDate: /свободн|available/i.test(text) ? post.postedOn : null,
    listerName: brokerName,
    listerContact: phone ? normalisePhone(phone) : null,
    listerRole: brokerName ? "broker" : "lister",
    feesAsStated: fees,
  };
}

/** Broker channels show only their newest posts, and an older post may still be for rent, so nothing is closed. */
async function syncBrokerChannel(
  source: TelegramListingSource,
  parsePost: (post: TelegramPost) => IngestedListing | null,
  ctx: PipelineExecutionContext,
): Promise<PipelineExecutionResult> {
  const read = await fetchTelegramPosts(ctx.fetchImpl, source.channel);
  return syncTelegramListings(
    ctx,
    source,
    read,
    read.posts.flatMap((post) => parsePost(post) ?? []),
  );
}

export const runTelegramBrokerIrina: PipelineHandler = (ctx) =>
  syncBrokerChannel(
    {
      channel: "brokeririna",
      platformId: "telegram-brokeririna",
      sourceTitle: "BrokerIrina (Telegram)",
      listerRole: "broker",
      closeMissing: false,
    },
    parseBrokerIrinaPost,
    ctx,
  );

export const runTelegramAptForRentNy: PipelineHandler = (ctx) =>
  syncBrokerChannel(
    {
      channel: "aptforrentNY",
      platformId: "telegram-aptforrentny",
      sourceTitle: "aptforrentNY (Telegram)",
      listerRole: "broker",
      closeMissing: false,
    },
    parseAptForRentNyPost,
    ctx,
  );
