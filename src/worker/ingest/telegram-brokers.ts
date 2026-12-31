import { type IngestedListing, syncIngestedListings } from "./listing-sync";
import { parseMoney } from "./operator-utils";
import type { PipelineExecutionContext, PipelineHandler } from "./pipeline-helpers";
import { fetchTelegramPosts, type TelegramPost, telegramPreviewUrl } from "./telegram-utils";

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
const BOROUGH_BY_ZIP3: Record<string, string> = {
  "100": "Manhattan",
  "101": "Manhattan",
  "102": "Manhattan",
  "103": "Staten Island",
  "104": "Bronx",
  "111": "Queens",
  "112": "Brooklyn",
  "113": "Queens",
  "114": "Queens",
  "116": "Queens",
};

function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 10 && lastTwo <= 20) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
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
  if (IRINA_NEIGHBOURHOODS.has(cleaned.toLowerCase())) return cleaned.split(/\s+/).map(titleWord).join(" ");
  return cleaned
    .split(/\s+and\s+/i)
    .map(normaliseStreet)
    .join(" and ");
}

/** Amenity notes such as "With parking and terrace", which the research corpus files as stated fees. */
function readIrinaNote(line: string): { note: string | null; rest: string } {
  if (/bills are included/i.test(line)) {
    return { note: "Bills are included", rest: line.replace(/,?\s*bills are included\s*$/i, "") };
  }
  const withMatch = line.match(/\bwith\s+(.+?)(?=\s+on\s+|\s*$)/i);
  if (withMatch?.[1]) {
    const amenities = withMatch[1].trim().replace(/,+$/, "").replace(/,\s*/g, " and ");
    return { note: `With ${amenities}`, rest: line };
  }
  return { note: /,\s*lower level\s*,/i.test(line) ? "Lower level" : null, rest: line };
}

/**
 * Reads one post of @BrokerIrina, such as "3 bedroom, 1.5 bathroom on Emmons, $2500". Every post is in Brooklyn and
 * names a cross-street, never a house number. Returns null for a post without a location.
 */
function parseBrokerIrinaPost(post: TelegramPost): IngestedListing | null {
  if (!post.text) return null;
  const { note, rest } = readIrinaNote(post.text.replace(/\s+/g, " ").trim());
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
 * Reads one bilingual post of @aptforrentNY, whose lines start with emoji: 🏠 size ("1 Бедрум"), 📍 cross-streets,
 * "район <neighbourhood> ZIP <zip>", 💸 rent, and the broker's phone. Returns null for a post without a 📍 line.
 */
function parseAptForRentNyPost(post: TelegramPost): IngestedListing | null {
  const text = post.text;
  const locationLine = text?.split("\n").find((line) => line.includes("📍"));
  const street = locationLine
    ?.split("📍")[1]
    ?.trim()
    .replace(/^(адрес|address)\s*:?\s*/i, "")
    .trim();
  if (!text || !street) return null;

  const beds = text.match(/(\d+)\s*(?:Бедрум|бедрум|Bedroom|bedroom|BR\b)/)?.[1];
  const baths = text.match(/(\d+(?:\.\d+)?)\s*bathroom/i)?.[1];
  const neighbourhood = text.match(/район\s+([A-Za-z][A-Za-z ]*?)(?:\s+ZIP|\s*$)/m)?.[1]?.trim();
  const zip = text.match(/ZIP\s*(\d{5})/i)?.[1] ?? null;
  const borough = zip ? (BOROUGH_BY_ZIP3[zip.slice(0, 3)] ?? null) : null;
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

interface BrokerChannel {
  channel: string;
  platformId: string;
  sourceTitle: string;
  parsePost: (post: TelegramPost) => IngestedListing | null;
}

/** The channels show only their newest posts, so a listing that is not shown may still be for rent. */
async function syncBrokerChannel(ctx: PipelineExecutionContext, source: BrokerChannel) {
  const posts = await fetchTelegramPosts(ctx.fetchImpl, source.channel);
  const listings = posts.flatMap((post) => source.parsePost(post) ?? []);
  if (listings.length === 0) throw new Error(`@${source.channel}: no post carried a listing`);
  const result = await syncIngestedListings(ctx.db, listings, {
    platformId: source.platformId,
    sourceTitle: source.sourceTitle,
    sourceUrl: telegramPreviewUrl(source.channel),
    listerRole: "broker",
    availabilityTier: "claimed",
    closeMissing: false,
    nowIso: ctx.nowIso,
    dryRun: ctx.dryRun,
  });
  return { ...result, recordsFetched: posts.length, recordsSkipped: posts.length - result.recordsUpserted };
}

export const runTelegramBrokerIrina: PipelineHandler = (ctx) =>
  syncBrokerChannel(ctx, {
    channel: "brokeririna",
    platformId: "telegram-brokeririna",
    sourceTitle: "BrokerIrina (Telegram)",
    parsePost: parseBrokerIrinaPost,
  });

export const runTelegramAptForRentNy: PipelineHandler = (ctx) =>
  syncBrokerChannel(ctx, {
    channel: "aptforrentNY",
    platformId: "telegram-aptforrentny",
    sourceTitle: "aptforrentNY (Telegram)",
    parsePost: parseAptForRentNyPost,
  });
