import {
  extractBalancedJson,
  extractJsonLdBlocks,
  nextOccurrenceMmDd,
  type OperatorListing,
  parseBaths,
  parseBeds,
  parseIsoDate,
  parseMoney,
  parseSqft,
  syncOperatorListings,
  walkJson,
} from "./operator-utils";
import { NYC_ZIP3_PREFIXES } from "./listing-sync";
import { fetchHtml, type PipelineHandler, stableId } from "./pipeline-helpers";

const AVALON_URL = "https://new.avaloncommunities.com/new-york/new-york-city-apartments/";
const ROCKROSE_URL = "https://rockrose.com/availabilities/";
const RELATED_URL = "https://www.relatedrentals.com/search?city[]=New%20York%20City";
const STONEHENGE_URL = "https://www.stonehengenyc.com/apartments";
const UDR_INDEX_URL = "https://www.udr.com/new-york-city-apartments/";
const UDR_FALLBACK_URL = "https://www.udr.com/new-york-city-apartments/chelsea/21-chelsea/apartments-pricing/";
const UDR_MAX_COMMUNITY_PAGES = 12;
// Bound each Rockrose card slice so regex matches never bleed into the next grid card.
const MAX_ROCKROSE_CARD_CHARS = 3000;

function safeAbsoluteUrl(raw: string | undefined, base: string, allowedHost: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.startsWith("//")) return null;
  try {
    const resolved = new URL(trimmed, base);
    const hostOk = resolved.hostname === allowedHost || resolved.hostname.endsWith(`.${allowedHost}`);
    if (resolved.protocol !== "https:" || !hostOk) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function isAvailableStatus(status: string): boolean {
  const lower = status.toLowerCase();
  return lower.includes("available") && !lower.replace(/\s+/g, "").includes("notavailable");
}

function cleanAvalonStreet(rawLine1: string, unitName: string): string {
  let line1 = rawLine1.replace(/\s*#\s*\S+\s*$/, "").trim();
  if (unitName && line1.toUpperCase().endsWith(` ${unitName.toUpperCase()}`)) {
    line1 = line1.slice(0, line1.length - unitName.length).trimEnd();
  }
  return line1
    .replace(/\s+Apartments?$/i, "")
    .replace(/\s+Apt\.?$/i, "")
    .trim();
}

export const runAvalonBay: PipelineHandler = async (ctx) => {
  const html = await fetchHtml(ctx.fetchImpl, AVALON_URL);
  const marker = html.indexOf("Fusion.globalContent=");
  if (marker < 0) {
    throw new Error("AvalonBay: Fusion.globalContent not found on search page");
  }
  const data = extractBalancedJson(html, marker);
  const commUrls = new Map<string, string>();
  for (const node of walkJson(data)) {
    if (typeof node.communityId === "string" && typeof node.url === "string") {
      commUrls.set(node.communityId, node.url);
    }
  }

  const listings: OperatorListing[] = [];
  for (const node of walkJson(data)) {
    if (typeof node.unitId !== "string" || typeof node.unitStatus !== "string") continue;
    if (!isAvailableStatus(node.unitStatus)) continue;

    const addr = (node.address && typeof node.address === "object" ? node.address : {}) as Record<string, unknown>;
    const zip = String(addr.zip ?? "").slice(0, 5);
    if (String(addr.state ?? "NY") !== "NY" || !NYC_ZIP3_PREFIXES.has(zip.slice(0, 3))) continue;

    const unitName = String(node.unitName ?? "").trim();
    const line1 = cleanAvalonStreet(String(addr.addressLine1 ?? ""), unitName);
    const city = String(addr.city ?? "New York").trim();
    const addressRaw = `${line1}, ${city}, NY ${zip}`.trim();

    const pricingRoot = (node.startingAtPricesUnfurnished ?? {}) as {
      prices?: { price?: unknown; totalPrice?: unknown };
    };
    const rent = parseMoney(pricingRoot.prices?.price ?? pricingRoot.prices?.totalPrice);
    const avail = parseIsoDate(node.availableDateUnfurnished ?? node.availableDateFurnished);
    const commPath = typeof node.communityId === "string" ? commUrls.get(node.communityId) : undefined;
    const listingUrl =
      safeAbsoluteUrl(commPath, "https://www.avaloncommunities.com/", "avaloncommunities.com") ?? AVALON_URL;

    listings.push({
      platformListingId: node.unitId,
      listingUrl,
      addressRaw,
      unit: unitName || null,
      zipHint: zip,
      rent,
      beds: parseBeds(node.bedroomNumber),
      baths: parseBaths(node.bathroomNumber),
      sqft: parseSqft(node.squareFeet),
      availableDate: avail,
      listerName: "AvalonBay Communities",
    });
  }

  if (listings.length === 0) {
    throw new Error("AvalonBay: no available NYC units in embedded JSON");
  }

  return syncOperatorListings(ctx.db, {
    platformId: "avalonbay-communities",
    sourceTitle: "AvalonBay Communities",
    sourceUrl: AVALON_URL,
    listings,
    nowIso: ctx.nowIso,
    dryRun: ctx.dryRun,
    closeMissing: true,
  });
};

export const runRockrose: PipelineHandler = async (ctx) => {
  const html = await fetchHtml(ctx.fetchImpl, ROCKROSE_URL);
  const listings: OperatorListing[] = [];
  const chunks = html.split("grid-card__card-content");

  for (const rawChunk of chunks.slice(1)) {
    const chunk = rawChunk.slice(0, MAX_ROCKROSE_CARD_CHARS);
    const addressMatch = chunk.match(/<span class='address'>([^<]+),<br\s*\/?>([^<]+)<\/span>/);
    const linkMatch = chunk.match(/href="(https:\/\/rockrose\.com\/listing\/[^"]+)"/);
    const priceMatch = chunk.match(/<li class='price'>\s*\$([\d,]+)/);
    const sizeMatch = chunk.match(/<li class='size'>\s*([^<]+)/);
    if (!addressMatch?.[1] || !addressMatch[2] || !linkMatch?.[1] || !priceMatch?.[1]) continue;

    const unitMatch = chunk.match(/<span class='address'>#([^<]+)<\/span>/);
    const addressRaw = `${addressMatch[1].trim()}, ${addressMatch[2].trim()}`;
    const sizeText = sizeMatch?.[1]?.trim() ?? "";
    const bathMatch = sizeText.match(/(\d+(?:\.\d+)?)\s*Bath/i);
    const slug = linkMatch[1].replace(/\/+$/, "").split("/").pop() ?? "";

    listings.push({
      platformListingId: slug,
      listingUrl: linkMatch[1],
      addressRaw,
      unit: unitMatch?.[1]?.trim() ?? null,
      rent: parseMoney(priceMatch[1]),
      beds: parseBeds(sizeText),
      baths: bathMatch?.[1] ? parseBaths(bathMatch[1]) : null,
      listerName: "Rockrose Development",
    });
  }

  if (listings.length === 0) {
    throw new Error("Rockrose: no availability cards parsed");
  }

  return syncOperatorListings(ctx.db, {
    platformId: "rockrose",
    sourceTitle: "Rockrose Development",
    sourceUrl: ROCKROSE_URL,
    listings,
    nowIso: ctx.nowIso,
    dryRun: ctx.dryRun,
    closeMissing: true,
  });
};

export const runRelatedRentals: PipelineHandler = async (ctx) => {
  const html = await fetchHtml(ctx.fetchImpl, RELATED_URL);
  const cards: Array<{
    apiId: string;
    price: number | null;
    url: string;
    buildingUrl: string;
    title: string;
    avail: string | null;
  }> = [];
  const articleRegex = /<article[^>]*node--type-unit[^>]*>[\s\S]*?<\/article>/g;
  let match = articleRegex.exec(html);
  while (match !== null) {
    const block = match[0];
    const api = block.match(/data-api-id="(\d+)"/);
    const price = block.match(/data-price="([\d.]+)"/);
    const href = block.match(/href="(\/apartment-rentals\/[^"]+)"/);
    const title = block.match(/<h3 class="title">([^<]+)<\/h3>/);
    const plain = block.replace(/<[^>]+>/g, " ");
    const avail = plain.match(/Available:\s*(\d{1,2}\/\d{1,2})/);
    const url = href?.[1] ? safeAbsoluteUrl(href[1], RELATED_URL, "relatedrentals.com") : null;
    if (api?.[1] && url) {
      // Related unit URLs sit one path segment below their parent building page.
      const buildingUrl = url.slice(0, url.lastIndexOf("/"));
      cards.push({
        apiId: api[1],
        price: price?.[1] ? parseMoney(price[1]) : null,
        url,
        buildingUrl,
        title: title?.[1] ?? "",
        avail: avail?.[1] ?? null,
      });
    }
    match = articleRegex.exec(html);
  }

  if (cards.length === 0) {
    throw new Error("Related Rentals: no unit cards on the search page");
  }

  const addrByBuilding = new Map<string, string | null>();
  for (const card of cards) {
    if (addrByBuilding.has(card.buildingUrl)) continue;
    let resolvedAddr: string | null = null;
    try {
      const buildingHtml = await fetchHtml(ctx.fetchImpl, card.buildingUrl);
      // Example: "450 West 42nd Street, New York, NY 10036"
      const fullMatch = buildingHtml.match(
        /(\d{1,5}\s+[^<,]{3,60},\s*(?:New York|Brooklyn|Queens|Bronx|Staten Island),\s*NY\s*\d{5})/,
      );
      if (fullMatch?.[1]) {
        resolvedAddr = fullMatch[1];
      } else {
        // Example fallback without ZIP: "450 West 42nd Street"
        const shortMatch = buildingHtml.match(
          /(\d{1,5}\s+(?:West|East)\s+\d+(?:st|nd|rd|th)?\s+Street|\d{1,5}\s+[A-Z][A-Za-z ]+?\s+(?:Avenue|Boulevard|Street|Place|Road|Drive))/,
        );
        if (shortMatch?.[1]) resolvedAddr = `${shortMatch[1]}, New York, NY`;
      }
    } catch {
      // Fall back to the building slug when an individual building detail page fails to load.
      resolvedAddr = null;
    }
    addrByBuilding.set(card.buildingUrl, resolvedAddr);
  }

  const listings: OperatorListing[] = cards.map((card) => {
    const slugTitle = (card.buildingUrl.split("/").pop() ?? "Related")
      .replace(/-/g, " ")
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
    const addressRaw = addrByBuilding.get(card.buildingUrl) ?? `${slugTitle}, New York, NY`;
    const titleMatch = card.title.match(/^([\d.]+)\s*Bedroom,\s*([\d.]+)\s*Bath/i);
    return {
      platformListingId: card.apiId,
      listingUrl: card.url,
      addressRaw,
      rent: card.price,
      beds: titleMatch?.[1] ? parseBeds(titleMatch[1]) : parseBeds(card.title),
      baths: titleMatch?.[2] ? parseBaths(titleMatch[2]) : null,
      availableDate: nextOccurrenceMmDd(card.avail, ctx.nowIso),
      listerName: "Related Rentals",
    };
  });

  return syncOperatorListings(ctx.db, {
    platformId: "related-rentals",
    sourceTitle: "Related Rentals",
    sourceUrl: RELATED_URL,
    listings,
    nowIso: ctx.nowIso,
    dryRun: ctx.dryRun,
    closeMissing: true,
  });
};

export const runStonehengeNyc: PipelineHandler = async (ctx) => {
  const html = await fetchHtml(ctx.fetchImpl, STONEHENGE_URL);
  const listings: OperatorListing[] = [];

  for (const block of extractJsonLdBlocks(html)) {
    for (const node of walkJson(block)) {
      if (
        node["@type"] !== "Product" ||
        !node.offers ||
        typeof node.offers !== "object" ||
        Array.isArray(node.offers)
      ) {
        continue;
      }
      const name = String(node.name ?? "");
      const desc = String(node.description ?? "");
      // Example: "Stonehenge LIC 004B - Studio" -> [building, unit, bedLabel]
      const nameMatch = name.match(/^(.*?)\s+(\S+)\s+-\s+(.+)$/);
      const addrMatch = desc.match(/at\s+(.+?),\s*(?:NY|New York)\b/);
      if (!nameMatch?.[2] || !nameMatch[3] || !addrMatch?.[1]) continue;

      const unit = nameMatch[2];
      const addressRaw = addrMatch[1].trim();
      const sqftMatch = desc.match(/(\d[\d,]*)\s*sq\s*ft/i);
      const offers = node.offers as { price?: unknown };

      listings.push({
        platformListingId: stableId("sh", `${addressRaw}|${unit}`),
        listingUrl: STONEHENGE_URL,
        addressRaw,
        unit,
        rent: parseMoney(offers.price),
        beds: parseBeds(nameMatch[3]),
        sqft: sqftMatch?.[1] ? parseSqft(sqftMatch[1]) : null,
        listerName: "Stonehenge NYC",
      });
    }
  }

  if (listings.length === 0) {
    throw new Error("Stonehenge NYC: no JSON-LD unit products found");
  }

  // Stonehenge exposes only page 1 publicly (pagination is robots-disallowed), so never close unseen units.
  return syncOperatorListings(ctx.db, {
    platformId: "stonehenge-nyc",
    sourceTitle: "Stonehenge NYC",
    sourceUrl: STONEHENGE_URL,
    listings,
    nowIso: ctx.nowIso,
    dryRun: ctx.dryRun,
    closeMissing: false,
  });
};

export const runUdr: PipelineHandler = async (ctx) => {
  const pages = new Set<string>([UDR_FALLBACK_URL]);
  try {
    const indexHtml = await fetchHtml(ctx.fetchImpl, UDR_INDEX_URL);
    const hrefRegex = /href="(\/new-york-city-apartments\/[^"]+\/apartments-pricing\/)"/g;
    let match = hrefRegex.exec(indexHtml);
    while (match !== null) {
      const url = safeAbsoluteUrl(match[1], "https://www.udr.com", "udr.com");
      if (url) pages.add(url);
      match = hrefRegex.exec(indexHtml);
    }
  } catch {
    // Fall back to the primary Chelsea pricing page if index discovery fails.
  }

  const listings: OperatorListing[] = [];
  for (const pageUrl of [...pages].sort().slice(0, UDR_MAX_COMMUNITY_PAGES)) {
    let html: string;
    try {
      html = await fetchHtml(ctx.fetchImpl, pageUrl);
    } catch {
      // Skip individual community pages that fail transiently while collecting the rest.
      continue;
    }
    const marker = html.indexOf('"floorPlans":');
    if (marker < 0) continue;
    let plans: unknown;
    try {
      plans = extractBalancedJson(html, marker + '"floorPlans":'.length);
    } catch {
      // Skip malformed floorPlans JSON on a single community page.
      continue;
    }
    if (!Array.isArray(plans)) continue;

    const addrMatch = html.match(/"propertyAddress":"([^"]+)"/);
    const zipMatch = html.match(/"propertyZip":"?(\d{5})/);
    const addressRaw = addrMatch?.[1]?.trim() ?? pageUrl;
    const slug = pageUrl.includes("/apartments-pricing")
      ? (pageUrl.replace(/\/+$/, "").split("/").slice(-2)[0] ?? "udr")
      : "udr";

    for (const plan of plans) {
      if (!plan || typeof plan !== "object" || Array.isArray(plan)) continue;
      const rec = plan as Record<string, unknown>;
      if (rec.id == null) continue;
      const rawDate = String(rec.availableDate ?? "");
      // ASP.NET JSON date format, e.g. "/Date(1802908800000)/"
      const msMatch = rawDate.match(/Date\((\d+)/);
      const availableDate = msMatch?.[1]
        ? new Date(Number(msMatch[1])).toISOString().slice(0, 10)
        : parseIsoDate(rawDate);

      listings.push({
        platformListingId: `${slug}-${String(rec.id)}`,
        listingUrl: pageUrl,
        addressRaw,
        zipHint: zipMatch?.[1] ?? null,
        rent: parseMoney(rec.rentMin),
        beds: parseBeds(rec.bedRooms),
        baths: parseBaths(rec.bathRooms),
        sqft: parseSqft(rec.sqFtMin),
        availableDate,
        listerName: "UDR",
        // Store the floor plan label in fees_as_stated so renters know this row is a floor-plan tier.
        feesAsStated: typeof rec.Name === "string" && rec.Name.trim() ? `Floor plan: ${rec.Name.trim()}` : null,
      });
    }
  }

  if (listings.length === 0) {
    throw new Error("UDR: no floor plans parsed from any NYC pricing page");
  }

  // UDR's public pricing pages expose floor plans rather than unit-level IDs, so never close existing unit rows.
  return syncOperatorListings(ctx.db, {
    platformId: "udr",
    sourceTitle: "UDR NYC Apartments",
    sourceUrl: UDR_INDEX_URL,
    listings,
    nowIso: ctx.nowIso,
    dryRun: ctx.dryRun,
    closeMissing: false,
  });
};
