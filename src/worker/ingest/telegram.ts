import { extractNycZip, type IngestedListing } from "./listing-sync";
import { parseMoney } from "./operator-utils";
import { dateInNewYork, type PipelineHandler, runStatementChunks, stableId } from "./pipeline-helpers";
import { fetchTelegramPosts, syncTelegramListings, type TelegramPost } from "./telegram-utils";

const RERENTAL_CHANNEL = "rerentalalert";
const RERENTAL_PLATFORM_ID = "telegram-rerentalalert";
/** Pathways read from the channel. They have no BBL, and the channel is not NYCHDC, so `nychdc_rerental` stays 0. */
const RERENTAL_KIND = "telegram-rerental";
const RERENTAL_TITLE = "ReRentalAlert (Telegram)";
const BOROUGHS = "Manhattan|Brooklyn|Queens|Bronx|Staten Island";
// Example headlines: "2BR in Queens, $3,282/mo", "Studio in the Bronx", "Apartment, $1,450/mo"
const HEADLINE_RE = new RegExp(`^(.*?)(?:\\s+in\\s+(?:the\\s+)?(${BOROUGHS}))?(?:,\\s*\\$([\\d,]+)\\/mo)?\\s*$`);
// Example unit bullet: "2BR, $1,266/mo, 55% AMI". Income-limit bullets ("$89,029–$176,410") do not match.
const UNIT_BULLET_RE = /^(Studio|\d+\s*BR)\b(?:.*?\$([\d,]+)\/mo)?/i;

/** One income-restricted re-rental alert, read from a post of the channel. */
interface RerentalAlert {
  listing: IngestedListing;
  buildingName: string | null;
  borough: string | null;
  /** The source has put the home on hold: it takes no new applications for now. */
  onHold: boolean;
  rentMin: number | null;
  rentMax: number | null;
  bedSizes: number[];
}

function bedsFromLabel(label: string): number | null {
  if (/^studio/i.test(label)) return 0;
  const match = label.match(/^(\d+)\s*BR/i);
  return match?.[1] ? Number(match[1]) : null;
}

interface UnitMix {
  bedSizes: number[];
  rents: number[];
}

function readUnitBullets(lines: readonly string[]): UnitMix {
  const mix: UnitMix = { bedSizes: [], rents: [] };
  for (const line of lines) {
    if (!line.startsWith("•")) continue;
    const match = line.replace(/^•\s*/, "").match(UNIT_BULLET_RE);
    if (!match?.[1]) continue;
    const beds = bedsFromLabel(match[1]);
    if (beds !== null && !mix.bedSizes.includes(beds)) mix.bedSizes.push(beds);
    const rent = match[2] ? parseMoney(match[2]) : null;
    if (rent !== null) mix.rents.push(rent);
  }
  mix.bedSizes.sort((a, b) => a - b);
  return mix;
}

/** Splits "The Hana AKA 45-1 215th Place" into a building name and a street address. */
function splitBuildingName(location: string): { buildingName: string | null; address: string } {
  const aka = location.match(/^(.*?)\s+AKA\s+(.+)$/i);
  if (aka?.[1] && aka[2]) return { buildingName: aka[1].trim(), address: aka[2].trim() };
  // A location without a digit is a building name such as "J&J Tower", published without a street address.
  return /\d/.test(location)
    ? { buildingName: null, address: location }
    : { buildingName: location, address: location };
}

/** Reads a post from @ReRentalAlert. Returns null for a post without a 🏠 headline or a 📍 location. */
function parseRerentalAlert(post: TelegramPost): RerentalAlert | null {
  const lines = (post.text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const headline = lines.find((line) => line.startsWith("🏠"))?.replace(/^🏠\s*/, "");
  const locationLine = lines.find((line) => line.startsWith("📍"))?.replace(/^📍\s*/, "");
  if (!headline || !locationLine) return null;

  const onHold = lines.some((line) => line.toLowerCase().startsWith("on hold at the source"));
  const headlineMatch = headline.match(HEADLINE_RE);
  const unitType = headlineMatch?.[1]?.trim() ?? headline;
  const borough = headlineMatch?.[2] ?? null;
  const headlineRent = headlineMatch?.[3] ? parseMoney(headlineMatch[3]) : null;
  const { buildingName, address } = splitBuildingName(locationLine.replace(/,\s*\d+(?:\.\d+)?%\s*AMI\s*$/i, ""));
  const needsBorough = Boolean(borough && !address.includes(borough) && !/\bNY\s+\d{5}\b/.test(address));
  const addressRaw = needsBorough ? `${address}, ${borough}` : address;

  const mix = readUnitBullets(lines);
  const isMultiUnit = mix.bedSizes.length > 0;
  const singleBeds = isMultiUnit ? null : bedsFromLabel(unitType);
  const singleBedSizes = singleBeds === null ? [] : [singleBeds];
  const headlineRents = headlineRent === null ? [] : [headlineRent];
  const rents = isMultiUnit ? mix.rents : headlineRents;

  return {
    listing: {
      platformListingId: post.id,
      listingUrl: post.url,
      addressRaw,
      borough,
      rent: isMultiUnit ? null : headlineRent,
      beds: singleBeds,
      dateListed: post.postedOn,
      listerName: "ReRentalAlert",
      applyUrl: post.externalLinks[0] ?? null,
    },
    buildingName,
    borough,
    onHold,
    rentMin: rents.length > 0 ? Math.min(...rents) : null,
    rentMax: rents.length > 0 ? Math.max(...rents) : null,
    bedSizes: isMultiUnit ? mix.bedSizes : singleBedSizes,
  };
}

function alertPathwayId(alert: RerentalAlert): string {
  return stableId("tgr", `${RERENTAL_PLATFORM_ID}:${alert.listing.platformListingId}`);
}

function buildPathwayUpsert(db: D1Database, alert: RerentalAlert, retrievedOn: string): D1PreparedStatement {
  const { listing } = alert;
  const zip = extractNycZip(listing.addressRaw);
  // The pipe-delimited form that `affordable_pathways.bed_sizes` uses for LIKE '%|1|%' filtering.
  const bedSizes = alert.bedSizes.length > 0 ? `|${alert.bedSizes.join("|")}|` : null;
  return db
    .prepare(
      `INSERT INTO affordable_pathways (
         pathway_id, bbl, pathway_kind, project_name, address_raw, borough, zip,
         open_now, waiting_list, rent_min, rent_max, bed_sizes, lottery_url, source_url, retrieved_on
       ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(pathway_id) DO UPDATE SET
         project_name = excluded.project_name,
         address_raw = excluded.address_raw,
         borough = excluded.borough,
         zip = excluded.zip,
         open_now = excluded.open_now,
         waiting_list = excluded.waiting_list,
         rent_min = excluded.rent_min,
         rent_max = excluded.rent_max,
         bed_sizes = excluded.bed_sizes,
         lottery_url = excluded.lottery_url,
         source_url = excluded.source_url,
         retrieved_on = excluded.retrieved_on`,
    )
    .bind(
      alertPathwayId(alert),
      RERENTAL_KIND,
      alert.buildingName ?? listing.addressRaw,
      listing.addressRaw,
      alert.borough,
      zip,
      // A home on hold takes no applications now but may again, so it is stored as waiting-list only.
      alert.onHold ? 0 : 1,
      alert.onHold ? 1 : 0,
      alert.rentMin,
      alert.rentMax,
      bedSizes,
      listing.applyUrl ?? listing.listingUrl,
      listing.listingUrl,
      retrievedOn,
    );
}

/** Closes every re-rental alert that is not among `listedIds`. */
function buildCloseOldAlerts(db: D1Database, listedIds: readonly string[]): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE affordable_pathways SET open_now = 0, waiting_list = 0
       WHERE pathway_kind = ? AND (open_now = 1 OR waiting_list = 1)
         AND pathway_id NOT IN (SELECT value FROM json_each(?))`,
    )
    .bind(RERENTAL_KIND, JSON.stringify(listedIds));
}

/**
 * Syncs @ReRentalAlert into `listings`, and into `affordable_pathways` so the alerts can show beside the lotteries.
 * The channel posts each home once and its preview shows only the newest posts, so an alert that left those pages is
 * closed in both tables. That happens only after a complete read, because a failed page would hide open alerts.
 */
export const runTelegramRerentalAlert: PipelineHandler = async (ctx) => {
  const read = await fetchTelegramPosts(ctx.fetchImpl, RERENTAL_CHANNEL);
  const alerts = read.posts.flatMap((post) => parseRerentalAlert(post) ?? []);
  const result = await syncTelegramListings(
    ctx,
    {
      channel: RERENTAL_CHANNEL,
      platformId: RERENTAL_PLATFORM_ID,
      sourceTitle: RERENTAL_TITLE,
      listerRole: "lister",
      closeMissing: read.complete,
    },
    read,
    alerts.map((alert) => alert.listing),
  );

  if (!ctx.dryRun) {
    const retrievedOn = dateInNewYork(ctx.nowIso);
    const statements = alerts.map((alert) => buildPathwayUpsert(ctx.db, alert, retrievedOn));
    if (read.complete) statements.push(buildCloseOldAlerts(ctx.db, alerts.map(alertPathwayId)));
    await runStatementChunks(ctx.db, statements);
  }

  const onHoldCount = alerts.filter((alert) => alert.onHold).length;
  return {
    ...result,
    summary: `${result.summary} ${alerts.length - onHoldCount} re-rental alerts are open and ${onHoldCount} are on hold.`,
  };
};
