import {
  assertMostStillListed,
  closeMissingListings,
  keepEndedEpisodes,
  loadActiveListingKeys,
  MARK_LISTING_SEEN_SQL,
} from "./listing-lifecycle";
import {
  dateInNewYork,
  fetchHtml,
  type PipelineHandler,
  postJson,
  runStatementChunks,
  type StandaloneFetch,
  toFiniteNumber,
} from "./pipeline-helpers";

const BOOTSTRAP_URL = "https://housinganywhere.com/s/New-York--United-States";
// Mirrors HousingAnywhere's live search filters + NYC 5-borough bounding box.
const NYC_FILTER_BY =
  "(isSearchable:=true && isSyncedFromStudapart:!=true && exclusivityPartnerIDs:=0) && (_geoloc:(40.9176, -74.2591, 40.9176, -73.7004, 40.4774, -73.7004, 40.4774, -74.2591))";
const PLATFORM_ID = "housinganywhere";
const GROUPS_PER_PAGE = 100;
/** The most that Typesense allows. The largest group held 29 homes on 2026-12-31. */
const MAX_HOMES_PER_GROUP = 99;
/** Seven pages held all of New York on 2026-12-31. */
const MAX_PAGES = 40;
const MIN_VALID_SQFT = 100;
const MAX_VALID_SQFT = 5000;
// HousingAnywhere encodes "available now" using Go's zero-time sentinel.
const IMMEDIATE_AVAILABILITY_SENTINEL = "0001-01-01";

const BOROUGH_ALIASES: Record<string, string> = {
  manhattan: "Manhattan",
  "new york": "Manhattan",
  "new york city": "Manhattan",
  brooklyn: "Brooklyn",
  queens: "Queens",
  bronx: "Bronx",
  "the bronx": "Bronx",
  "staten island": "Staten Island",
};

const UTILITY_LABELS: Record<string, string> = {
  I: "Utilities included",
  E: "Utilities excluded",
  P: "Some utilities included",
};

interface TypesenseBootstrap {
  origin: string;
  collection: string;
  apiKey: string;
}

interface HousingAnywhereDocument {
  internalID?: number | string;
  propertyType?: string;
  unitTypePath?: string;
  street?: string;
  neighborhood?: string;
  city?: string;
  utilities?: string;
  pricingValues?: { flat?: number | null; monthly?: Record<string, number> | null } | null;
  bookableDateFromStart?: string;
  minimumStayMonths?: number;
  facility_bedroom_count?: string | number;
  facility_total_size?: string | number;
  advertiserFirstName?: string;
  landlordType?: string;
  successfulMoveInsCount?: number;
}

function isAllowedTypesenseHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "typesense.hainternal.dev" || lower.endsWith(".hainternal.dev") || lower.endsWith(".housinganywhere.com")
  );
}

function extractTypesenseConfig(html: string): TypesenseBootstrap {
  const match = html.match(/__PRELOADED_CONFIG__\s*=\s*(\{[\s\S]*?\});/);
  if (!match?.[1]) {
    throw new Error("HousingAnywhere bootstrap HTML missing __PRELOADED_CONFIG__");
  }
  const parsed = JSON.parse(match[1]) as {
    typesense?: { host?: string; collection?: string; apiKey?: string };
  };
  const rawHost = parsed.typesense?.host?.trim();
  const collection = parsed.typesense?.collection?.trim();
  const apiKey = parsed.typesense?.apiKey?.trim();
  if (!rawHost || !collection || !apiKey) {
    throw new Error("HousingAnywhere __PRELOADED_CONFIG__ missing typesense host, collection, or apiKey");
  }

  let parsedHost: URL;
  try {
    parsedHost = new URL(rawHost);
  } catch {
    throw new Error("HousingAnywhere bootstrap returned an invalid Typesense host URL");
  }
  if (parsedHost.protocol !== "https:" || !isAllowedTypesenseHost(parsedHost.hostname)) {
    throw new Error(`HousingAnywhere bootstrap returned an untrusted Typesense host: ${parsedHost.hostname}`);
  }
  return { origin: parsedHost.origin, collection, apiKey };
}

function resolveHousingAnywhereUrl(unitPath: string | undefined): string | null {
  const trimmed = unitPath?.trim();
  if (!trimmed || trimmed.startsWith("//")) return null;
  try {
    const resolved = new URL(trimmed, "https://housinganywhere.com");
    if (resolved.protocol !== "https:" || resolved.hostname !== "housinganywhere.com") {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function extractUsdRent(pricing: HousingAnywhereDocument["pricingValues"]): number | null {
  if (!pricing || typeof pricing !== "object") return null;
  const flat = toFiniteNumber(pricing.flat);
  if (flat !== null && flat > 0) return Math.round(flat);
  if (pricing.monthly && typeof pricing.monthly === "object") {
    const values = Object.values(pricing.monthly)
      .map(toFiniteNumber)
      .filter((n): n is number => n !== null && n > 0);
    if (values.length > 0) return Math.round(Math.min(...values));
  }
  return null;
}

function normalizeBorough(city: string | undefined): string | null {
  if (!city) return null;
  return BOROUGH_ALIASES[city.trim().toLowerCase()] ?? null;
}

function parseAvailability(rawIso: string | undefined, retrievedOn: string): { date: string | null; immediate: 0 | 1 } {
  if (!rawIso) return { date: null, immediate: 0 };
  const datePart = rawIso.slice(0, 10);
  if (datePart === IMMEDIATE_AVAILABILITY_SENTINEL) return { date: null, immediate: 1 };
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return { date: datePart, immediate: datePart <= retrievedOn ? 1 : 0 };
  }
  return { date: null, immediate: 0 };
}

function parseSqft(raw: string | number | undefined): number | null {
  const num = toFiniteNumber(raw);
  if (num === null || num < MIN_VALID_SQFT || num > MAX_VALID_SQFT) return null;
  return Math.round(num);
}

function formatFeesNote(doc: HousingAnywhereDocument): string | null {
  const parts: string[] = [];
  if (doc.propertyType) parts.push(doc.propertyType.toLowerCase().replace(/_/g, " "));
  const utilityLabel = doc.utilities ? UTILITY_LABELS[doc.utilities] : undefined;
  if (utilityLabel) parts.push(utilityLabel);
  if (typeof doc.minimumStayMonths === "number" && doc.minimumStayMonths > 0) {
    parts.push(`${doc.minimumStayMonths}mo min stay`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

const internalIdOf = ({ internalID }: HousingAnywhereDocument) => (internalID != null ? String(internalID).trim() : "");
const listingKeyOf = (internalId: string) => `${PLATFORM_ID}:${internalId}`;

function buildListingStatement(
  db: D1Database,
  doc: HousingAnywhereDocument,
  retrievedOn: string,
): D1PreparedStatement | null {
  const internalId = internalIdOf(doc);
  const listingUrl = resolveHousingAnywhereUrl(doc.unitTypePath);
  const rent = extractUsdRent(doc.pricingValues);
  if (!internalId || !listingUrl || rent === null) return null;

  const addressParts = [doc.street?.trim(), doc.neighborhood?.trim(), doc.city?.trim()].filter(Boolean);
  const addressRaw = addressParts.join(", ") || null;
  const addressNormalised = addressRaw ? addressRaw.replace(/\s+/g, " ").trim() : null;
  const borough = normalizeBorough(doc.city);
  const bedsRaw = toFiniteNumber(doc.facility_bedroom_count);
  const beds = bedsRaw !== null && bedsRaw >= 0 ? bedsRaw : null;
  const availability = parseAvailability(doc.bookableDateFromStart, retrievedOn);
  const listerRole = doc.landlordType === "private-landlord" ? "owner" : "manager";
  const tier =
    typeof doc.successfulMoveInsCount === "number" && doc.successfulMoveInsCount > 0 ? "verified" : "claimed";

  return db
    .prepare(
      `INSERT INTO listings (
         listing_key, platform_id, platform_listing_id, listing_url, bbl, geo_valid,
         address_raw, address_normalised, borough, rent, beds, sqft,
         lister_name, lister_role, apply_url, available_date, available_immediate,
         fees_as_stated, availability_tier, status, first_seen, last_seen, episode_count
       ) VALUES (?, 'housinganywhere', ?, ?, NULL, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, 1)
       ON CONFLICT(listing_key) DO UPDATE SET
         listing_url = excluded.listing_url,
         address_raw = excluded.address_raw,
         address_normalised = excluded.address_normalised,
         borough = excluded.borough,
         rent = excluded.rent,
         beds = excluded.beds,
         sqft = excluded.sqft,
         lister_name = excluded.lister_name,
         lister_role = excluded.lister_role,
         apply_url = excluded.apply_url,
         available_date = excluded.available_date,
         available_immediate = excluded.available_immediate,
         fees_as_stated = excluded.fees_as_stated,
         availability_tier = excluded.availability_tier,
         ${MARK_LISTING_SEEN_SQL}`,
    )
    .bind(
      listingKeyOf(internalId),
      internalId,
      listingUrl,
      addressRaw,
      addressNormalised,
      borough,
      rent,
      beds,
      parseSqft(doc.facility_total_size),
      doc.advertiserFirstName?.trim() || null,
      listerRole,
      listingUrl,
      availability.date,
      availability.immediate,
      formatFeesNote(doc),
      tier,
      retrievedOn,
      retrievedOn,
    );
}

interface HomeGroup {
  /** The site shows homes of the same kind in one building as one. */
  key: string;
  homes: HousingAnywhereDocument[];
}

interface SearchPage {
  groups: HomeGroup[];
  /** Homes on all pages together. The site's count of groups differs between answers, but this one does not. */
  totalHomes: number;
}

async function fetchSearchPage(
  fetchImpl: StandaloneFetch,
  config: TypesenseBootstrap,
  page: number,
): Promise<SearchPage> {
  // Typesense /multi_search accepts JSON with text/plain (matching the browser client to avoid CORS preflight).
  const payload = await postJson<{
    results?: Array<{
      found_docs?: number;
      grouped_hits?: Array<{ group_key?: string[]; hits?: Array<{ document?: HousingAnywhereDocument }> }>;
    }>;
  }>(
    fetchImpl,
    new URL("/multi_search?use_cache=true", config.origin).toString(),
    {
      searches: [
        {
          collection: config.collection,
          q: "*",
          per_page: GROUPS_PER_PAGE,
          page,
          filter_by: NYC_FILTER_BY,
          group_by: "groupingAttributeV3",
          group_limit: MAX_HOMES_PER_GROUP,
          // Many homes share a date. Without the ID they change places between two requests, and one goes missing.
          sort_by: "isPartner:asc,dateFromTS:asc,internalID:asc",
        },
      ],
    },
    { "content-type": "text/plain", "x-typesense-api-key": config.apiKey },
  );
  const [result] = payload.results ?? [];
  const totalHomes = toFiniteNumber(result?.found_docs);
  if (!result?.grouped_hits || totalHomes === null) throw new Error(`HousingAnywhere page ${page} has no results`);
  const groups = result.grouped_hits.map(({ group_key, hits }) => ({
    key: JSON.stringify(group_key),
    homes: (hits ?? []).flatMap(({ document }) => (document ? [document] : [])),
  }));
  return { groups, totalHomes };
}

/** Fails unless every home arrived, because the caller closes the homes that are missing. */
async function fetchAllGroups(fetchImpl: StandaloneFetch, config: TypesenseBootstrap): Promise<HomeGroup[]> {
  // A group can move to the next page between two requests, and then arrives twice.
  const groupsByKey = new Map<string, HomeGroup>();
  let homeCount = 0;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const { groups, totalHomes } = await fetchSearchPage(fetchImpl, config, page);
    for (const group of groups) {
      if (groupsByKey.has(group.key)) continue;
      groupsByKey.set(group.key, group);
      homeCount += group.homes.length;
    }
    if (homeCount >= totalHomes) return [...groupsByKey.values()];
    if (groups.length === 0) throw new Error(`HousingAnywhere sent ${homeCount} of its ${totalHomes} homes`);
  }
  throw new Error(`HousingAnywhere has more than ${MAX_PAGES} pages`);
}

/**
 * One home stands for its group. It stays the same one while it is listed, because the site changes the order, and
 * another home at the front would look like one that left and one that came.
 */
function pickHomes({ homes }: HomeGroup, activeKeys: ReadonlySet<string>): HousingAnywhereDocument[] {
  const alreadyActive = homes.filter((home) => activeKeys.has(listingKeyOf(internalIdOf(home))));
  return alreadyActive.length > 0 ? alreadyActive : homes.slice(0, 1);
}

export const runHousingAnywhereNyc: PipelineHandler = async (ctx) => {
  const html = await fetchHtml(ctx.fetchImpl, BOOTSTRAP_URL);
  const groups = await fetchAllGroups(ctx.fetchImpl, extractTypesenseConfig(html));
  const activeKeys = await loadActiveListingKeys(ctx.db, PLATFORM_ID);
  const homes = groups.flatMap((group) => pickHomes(group, activeKeys));
  const today = dateInNewYork(ctx.nowIso);

  const upserts: D1PreparedStatement[] = [];
  const listingKeys = new Set<string>();
  for (const home of homes) {
    // A home that we cannot store, such as one without a rent, is still on the market.
    const internalId = internalIdOf(home);
    if (internalId) {
      const listingKey = listingKeyOf(internalId);
      // The site sends some homes twice.
      if (listingKeys.has(listingKey)) continue;
      listingKeys.add(listingKey);
    }
    const upsert = buildListingStatement(ctx.db, home, today);
    if (upsert) upserts.push(upsert);
  }
  assertMostStillListed(PLATFORM_ID, listingKeys.size, activeKeys.size);

  if (!ctx.dryRun) {
    const keysJson = JSON.stringify([...listingKeys]);
    await keepEndedEpisodes(ctx.db, keysJson);
    await runStatementChunks(ctx.db, upserts);
    await closeMissingListings(ctx.db, PLATFORM_ID, keysJson, today);
  }

  return {
    recordsFetched: homes.length,
    recordsUpserted: upserts.length,
    recordsSkipped: homes.length - upserts.length,
    // Every run reads all pages, so there is no cursor. The runner keeps an old one, which nothing reads.
    nextCursor: null,
    summary: `Synced ${upserts.length} HousingAnywhere NYC listings, all that the site shows.`,
    sourceTable: "listings",
    sourceTitle: "HousingAnywhere NYC Rentals (Typesense)",
    sourceUrl: BOOTSTRAP_URL,
  };
};
