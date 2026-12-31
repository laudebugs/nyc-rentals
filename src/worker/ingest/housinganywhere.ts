import { type PipelineHandler, runStatementChunks, toFiniteNumber } from "./types";

const BOOTSTRAP_URL = "https://housinganywhere.com/s/New-York--United-States";
// Mirrors HousingAnywhere's live search filters + NYC 5-borough bounding box.
const NYC_FILTER_BY =
  "(isSearchable:=true && isSyncedFromStudapart:!=true && exclusivityPartnerIDs:=0) && (_geoloc:(40.9176, -74.2591, 40.9176, -73.7004, 40.4774, -73.7004, 40.4774, -74.2591))";
const PER_PAGE = 100;
const FETCH_TIMEOUT_MS = 15_000;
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

function buildListingStatement(
  db: D1Database,
  doc: HousingAnywhereDocument,
  retrievedOn: string,
): D1PreparedStatement | null {
  const internalId = doc.internalID != null ? String(doc.internalID).trim() : "";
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
         status = 'active',
         off_market_date = NULL,
         last_seen = excluded.last_seen`,
    )
    .bind(
      `housinganywhere:${internalId}`,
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

export const runHousingAnywhereNyc: PipelineHandler = async (ctx) => {
  const htmlRes = await ctx.fetchImpl(BOOTSTRAP_URL, {
    headers: { accept: "text/html", "user-agent": "nyc-rentals-ingest/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!htmlRes.ok) {
    throw new Error(`HTTP ${htmlRes.status} from ${BOOTSTRAP_URL}`);
  }
  const config = extractTypesenseConfig(await htmlRes.text());
  const rawPage = Number(ctx.cursor?.page);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const searchUrl = new URL("/multi_search?use_cache=true", config.origin).toString();

  // Typesense /multi_search accepts JSON with text/plain (matching the browser client to avoid CORS preflight).
  const tsRes = await ctx.fetchImpl(searchUrl, {
    method: "POST",
    headers: { "content-type": "text/plain", "x-typesense-api-key": config.apiKey },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    body: JSON.stringify({
      searches: [
        {
          collection: config.collection,
          q: "*",
          per_page: PER_PAGE,
          page,
          filter_by: NYC_FILTER_BY,
          group_by: "groupingAttributeV3",
          group_limit: 1,
          sort_by: "isPartner:asc,dateFromTS:asc",
        },
      ],
    }),
  });
  if (!tsRes.ok) {
    throw new Error(`Typesense HTTP ${tsRes.status} on page ${page}`);
  }

  const payload = (await tsRes.json()) as {
    results?: Array<{
      found?: number;
      grouped_hits?: Array<{ hits?: Array<{ document?: HousingAnywhereDocument }> }>;
    }>;
  };
  const first = payload.results?.[0];
  const groups = first?.grouped_hits ?? [];
  const rawFound = toFiniteNumber(first?.found);
  const totalFound = rawFound !== null && rawFound >= 0 ? rawFound : groups.length;
  const totalPages = Math.max(1, Math.ceil(totalFound / PER_PAGE));
  const retrievedOn = ctx.nowIso.slice(0, 10);

  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;

  for (const group of groups) {
    const doc = group.hits?.[0]?.document;
    if (!doc) {
      recordsSkipped += 1;
      continue;
    }
    const stmt = buildListingStatement(ctx.db, doc, retrievedOn);
    if (!stmt) {
      recordsSkipped += 1;
      continue;
    }
    recordsUpserted += 1;
    if (!ctx.dryRun) statements.push(stmt);
  }

  if (!ctx.dryRun && statements.length > 0) {
    await runStatementChunks(ctx.db, statements);
  }

  // Wrap cursor back to page 1 once the final page of NYC listings is reached.
  const nextPage = page >= totalPages ? 1 : page + 1;

  return {
    recordsFetched: groups.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { page: nextPage, totalFound, totalPages },
    summary: `Synced ${recordsUpserted} HousingAnywhere NYC listings (page ${page}/${totalPages}, total=${totalFound}).`,
    sourceTable: "listings",
    sourceTitle: "HousingAnywhere NYC Rentals (Typesense)",
    sourceUrl: BOOTSTRAP_URL,
  };
};
