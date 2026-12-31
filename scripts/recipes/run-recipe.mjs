#!/usr/bin/env node
/**
 * Declarative site-recipe runner supporting offline fixture replay and live public HTTP collection.
 * Usage:
 *   node scripts/recipes/run-recipe.mjs --fixture nychdc-rerentals
 *   node scripts/recipes/run-recipe.mjs --live nychdc-rerentals [--out <file.jsonl>]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const FORBIDDEN_SOURCE_HOSTS = ["leadiq.com", "getprospect.com", "hireroger.com", "thebluebook.com"];
const MIN_ANNUAL_INCOME_USD = 10_000;
const MAX_ANNUAL_INCOME_USD = 500_000;
const MIN_VALID_SQFT = 100;
const MAX_VALID_SQFT = 5000;
const RECIPE_FETCH_TIMEOUT_MS = 15_000;
// HousingAnywhere encodes "available now" using Go's zero-time sentinel.
const IMMEDIATE_AVAILABILITY_SENTINEL = "0001-01-01";

const HTML_ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&#8226;": "•",
  "&bull;": "•",
};

const FEE_LINE_RE =
  /\b(application fee|broker['’]?s?\s*fee|security deposit|no fee|pet[\s-]*free|pet policy|credit check|utility|gas|electric|heat included|hot water)\b/i;

const AMENITY_LINE_RE =
  /\b(elevator|laundry|bike|bicycle|doorman|fitness|gym|roof\s*deck|lounge|dishwasher|air[\s-]*conditioning|parking|storage|security cameras|accessible entrance|community (room|center)|resident super|package room)\b/i;

const WAITING_LIST_RE =
  /\b(replenish\s+waiting\s+list|waiting\s+list\s+replenish|waitlist\s+only|join\s+the\s+waiting\s+list)\b/i;

// Matches notices stating that all offered homes are reserved for a disability group.
const DISABILITY_ONLY_PATTERNS = [
  // Example: "Only available apartments are adapted for Mobility..."
  /\bonly\s+(?:available\s+)?(?:units|apartments|homes)[\s\S]{0,80}(?:adapted|accessible)/i,
  // Example: "Reserved exclusively for households requiring Mobility Adapted units"
  /\breserved\s+(?:exclusively\s+)?for[\s\S]{0,80}(?:mobility|vision|hearing)/i,
  // Example: "Adapted for persons with Vision/Hearing disabilities"
  /\badapted\s+for\s+(?:persons|individuals|households)\s+with[\s\S]{0,80}(?:mobility|vision|hearing)/i,
];

const DISABILITY_LABELS = [
  { re: /\bmobility\s*(?:and|\/|&)\s*(?:vision|hearing)[\w\s/-]*\b/i, label: "Mobility and Vision/Hearing" },
  { re: /\b(?:vision|hearing)\s*(?:\/|and|&)\s*(?:vision|hearing)\b/i, label: "Vision/Hearing" },
  { re: /\bmobility[\s-]*(?:adapted|accessible|impaired|disability)\b/i, label: "Mobility Adapted" },
  { re: /\bhearing[\s-]*(?:adapted|accessible|impaired)\b/i, label: "Hearing Adapted" },
  { re: /\bvision[\s-]*(?:adapted|accessible|impaired)\b/i, label: "Vision Adapted" },
];

export function isForbiddenSourceUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return FORBIDDEN_SOURCE_HOSTS.some((forbidden) => host === forbidden || host.endsWith(`.${forbidden}`));
  } catch {
    const lower = rawUrl.toLowerCase();
    return FORBIDDEN_SOURCE_HOSTS.some((forbidden) => lower.includes(forbidden));
  }
}

export function assertAllowedSourceUrl(rawUrl, context = "sourceUrl") {
  if (isForbiddenSourceUrl(rawUrl)) {
    throw new Error(`Forbidden data-broker source URL rejected (${context}): ${rawUrl}`);
  }
}

function getByDotPath(obj, dotPath) {
  if (!dotPath || obj == null) return undefined;
  return String(dotPath)
    .split(".")
    .reduce((acc, part) => (acc != null && typeof acc === "object" ? acc[part] : undefined), obj);
}

export function validateRecipe(recipe) {
  if (!recipe || typeof recipe !== "object") {
    throw new Error("Recipe must be a JSON object");
  }
  const required = ["schemaVersion", "id", "origin", "execution", "responseMap"];
  for (const field of required) {
    if (!recipe[field]) throw new Error(`Recipe missing required field: ${field}`);
  }
  if (!recipe.execution.endpoint) {
    throw new Error("Recipe missing execution.endpoint");
  }
  if (!recipe.responseMap.itemsPath) {
    throw new Error("Recipe missing responseMap.itemsPath");
  }
  assertAllowedSourceUrl(recipe.origin, "recipe.origin");
  assertAllowedSourceUrl(recipe.execution.endpoint, "recipe.execution.endpoint");
  if (recipe.browserEntryUrl) {
    assertAllowedSourceUrl(recipe.browserEntryUrl, "recipe.browserEntryUrl");
  }
  if (recipe.execution.bootstrap?.url) {
    assertAllowedSourceUrl(recipe.execution.bootstrap.url, "recipe.execution.bootstrap.url");
  }
  return recipe;
}

function decodeHtml(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp|#8226|bull);/gi, (match) => HTML_ENTITIES[match.toLowerCase()] ?? match)
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\u00a0/g, " ");
}

/**
 * Preserves Queens hyphenated house numbers (e.g. `137-39 45TH AVENUE`) intact
 * while trimming surrounding whitespace and normalizing internal spacing.
 * Only strips secondary range suffix when separated by spaced hyphens (` - `).
 */
export function normalizeAddressForMatch(rawAddress) {
  if (!rawAddress) return null;
  const cleaned = decodeHtml(rawAddress)
    .replace(/\s+/g, " ")
    .replace(/\s+-\s+.*$/, "")
    .trim();
  return cleaned || null;
}

function extractZip(rawAddress) {
  if (!rawAddress) return null;
  const match = String(rawAddress).match(/\b(1[01]\d{3})\b/);
  return match ? match[1] : null;
}

function parseRentRange(rawRange) {
  if (!rawRange) return { rentMin: null, rentMax: null };
  const matches = [...String(rawRange).matchAll(/\$([\d,]+)/g)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (matches.length === 0) return { rentMin: null, rentMax: null };
  return { rentMin: Math.min(...matches), rentMax: Math.max(...matches) };
}

/**
 * Splits an HTML description into lines and classifies each line by its content
 * (amenities, transit, fees) rather than line order, so swapped descriptions never
 * put amenities such as "Elevator" into fees.
 */
export function parseDescriptionSections(descriptionHtml) {
  if (!descriptionHtml) return { amenities: [], transit: null, feesAsStated: null };
  const lines = String(descriptionHtml)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .split(/\r?\n/)
    .map((line) => decodeHtml(line).replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const amenities = [];
  const transitParts = [];
  const feeParts = [];

  for (const line of lines) {
    if (/^transit\s*:/i.test(line)) {
      transitParts.push(line.replace(/^transit\s*:\s*/i, "").trim());
    } else if (/^amenities\s*:/i.test(line)) {
      const items = line
        .replace(/^amenities\s*:\s*/i, "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      amenities.push(...items);
    } else if (AMENITY_LINE_RE.test(line)) {
      const items = line
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      amenities.push(...items);
    } else if (FEE_LINE_RE.test(line)) {
      feeParts.push(line);
    }
  }

  return {
    amenities: [...new Set(amenities)],
    transit: transitParts.length ? transitParts.join("; ") : null,
    feesAsStated: feeParts.length ? feeParts.join(" | ") : null,
  };
}

/**
 * Parses extracted NYCHDC notice PDF text for open vs. waiting-list status,
 * disability-only reservation, qualifying income bounds, and application contact details.
 */
export function parseNoticeText(text, fallbackAccessibility = null) {
  const content = String(text ?? "");
  const isWaitingList = WAITING_LIST_RE.test(content);
  const hasContent = content.trim().length > 0;
  const openNow = !isWaitingList && hasContent ? 1 : 0;

  let reservedFor = null;
  const isDisabilityOnly =
    DISABILITY_ONLY_PATTERNS.some((pattern) => pattern.test(content)) ||
    Boolean(fallbackAccessibility && /\bonly\b/i.test(String(fallbackAccessibility)));
  if (isDisabilityOnly) {
    const searchText = `${content} ${fallbackAccessibility ?? ""}`;
    for (const pattern of DISABILITY_LABELS) {
      if (pattern.re.test(searchText)) {
        reservedFor = pattern.label;
        break;
      }
    }
  }

  const incomeMatches = [...content.matchAll(/\$([\d,]{5,7})\b/g)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n >= MIN_ANNUAL_INCOME_USD && n <= MAX_ANNUAL_INCOME_USD);
  const incomeMin = incomeMatches.length ? Math.min(...incomeMatches) : null;
  const incomeMax = incomeMatches.length ? Math.max(...incomeMatches) : null;

  const emailMatch = content.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = content.match(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/);
  const monthMatch = content.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\b/i,
  );

  return {
    open_now: openNow,
    waiting_list: isWaitingList ? 1 : 0,
    income_min: incomeMin,
    income_max: incomeMax,
    reserved_for: reservedFor,
    apply_email: emailMatch ? emailMatch[0].toLowerCase() : null,
    apply_phone: phoneMatch ? phoneMatch[0].trim() : null,
    notice_month: monthMatch ? `${monthMatch[1]} ${monthMatch[2]}` : null,
  };
}

function resolveUrl(origin, maybeRelative) {
  if (!maybeRelative) return null;
  try {
    return new URL(String(maybeRelative), origin).toString();
  } catch {
    return null;
  }
}

export function extractPreloadedJson(html, configVar = "__PRELOADED_CONFIG__") {
  if (!html || typeof html !== "string") return null;
  const escaped = configVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = html.match(new RegExp(`${escaped}\\s*=\\s*(\\{[\\s\\S]*?\\});`));
  if (!match?.[1]) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function parseUsdPricingValues(pricing) {
  if (!pricing || typeof pricing !== "object") return { rentMin: null, rentMax: null };
  const flat = Number(pricing.flat);
  if (Number.isFinite(flat) && flat > 0) {
    return { rentMin: Math.round(flat), rentMax: Math.round(flat) };
  }
  if (pricing.monthly && typeof pricing.monthly === "object") {
    const vals = Object.values(pricing.monthly)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
    if (vals.length > 0) {
      return { rentMin: Math.round(Math.min(...vals)), rentMax: Math.round(Math.max(...vals)) };
    }
  }
  return { rentMin: null, rentMax: null };
}

function readTrimmedString(obj, path) {
  const value = getByDotPath(obj, path);
  if (value == null) return null;
  const cleaned = decodeHtml(String(value)).trim();
  return cleaned || null;
}

function readFiniteNumber(obj, path) {
  const value = getByDotPath(obj, path);
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseAvailabilityDate(rawIso) {
  if (!rawIso || typeof rawIso !== "string") return { availableDate: null, availableImmediate: false };
  const datePart = rawIso.slice(0, 10);
  if (datePart === IMMEDIATE_AVAILABILITY_SENTINEL) return { availableDate: null, availableImmediate: true };
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return { availableDate: datePart, availableImmediate: false };
  return { availableDate: null, availableImmediate: false };
}

function parseBoundedSqft(rawSqft) {
  const num =
    typeof rawSqft === "number"
      ? rawSqft
      : typeof rawSqft === "string" && rawSqft.trim() !== ""
        ? Number(rawSqft)
        : Number.NaN;
  if (!Number.isFinite(num) || num < MIN_VALID_SQFT || num > MAX_VALID_SQFT) return null;
  return Math.round(num);
}

function normalizeRecipeItem(recipe, rawEntry) {
  const map = recipe.responseMap;
  const rawItem = map.documentPath ? getByDotPath(rawEntry, map.documentPath) : rawEntry;
  if (!rawItem || typeof rawItem !== "object") return null;

  const id = String(getByDotPath(rawItem, map.id) ?? "").trim();
  const addressRaw = readTrimmedString(rawItem, map.addressRaw);
  const rentRange = readTrimmedString(rawItem, map.rentRange);
  const { rentMin, rentMax } = map.pricingValues
    ? parseUsdPricingValues(getByDotPath(rawItem, map.pricingValues))
    : parseRentRange(rentRange);
  const desc = parseDescriptionSections(getByDotPath(rawItem, map.descriptionHtml));
  const pdfUrl = resolveUrl(recipe.origin, getByDotPath(rawItem, map.pdfPath));
  const ctaUrl = resolveUrl(recipe.origin, getByDotPath(rawItem, map.ctaUrl));
  const availability = parseAvailabilityDate(getByDotPath(rawItem, map.availableDate));
  const rawGeoloc = getByDotPath(rawItem, map.geoloc);
  const latitude = Array.isArray(rawGeoloc) ? readFiniteNumber(rawGeoloc, "0") : null;
  const longitude = Array.isArray(rawGeoloc) ? readFiniteNumber(rawGeoloc, "1") : null;

  if (pdfUrl) assertAllowedSourceUrl(pdfUrl, "pdfUrl");
  if (ctaUrl) assertAllowedSourceUrl(ctaUrl, "ctaUrl");

  return {
    platformId: recipe.id,
    platformListingId: id,
    listingKey: `${recipe.id}:${id}`,
    title: readTrimmedString(rawItem, map.title),
    borough: readTrimmedString(rawItem, map.borough),
    neighborhood: readTrimmedString(rawItem, map.neighborhood),
    addressRaw,
    addressNormalised: normalizeAddressForMatch(addressRaw),
    zip: extractZip(addressRaw),
    rentRange,
    rentMin,
    rentMax,
    propertyType: readTrimmedString(rawItem, map.propertyType),
    bedroomsCopy: readTrimmedString(rawItem, map.bedroomsCopy),
    bedrooms: readFiniteNumber(rawItem, map.bedrooms),
    sqft: parseBoundedSqft(getByDotPath(rawItem, map.sqft)),
    utilities: readTrimmedString(rawItem, map.utilities),
    availableDate: availability.availableDate,
    availableImmediate: availability.availableImmediate,
    minimumStayMonths: readFiniteNumber(rawItem, map.minimumStayMonths),
    listerName: readTrimmedString(rawItem, map.listerName),
    landlordType: readTrimmedString(rawItem, map.landlordType),
    latitude,
    longitude,
    ageRestriction: readTrimmedString(rawItem, map.ageRestriction),
    accessibility: readTrimmedString(rawItem, map.accessibility),
    amenities: desc.amenities,
    transit: desc.transit,
    feesAsStated: desc.feesAsStated,
    pdfUrl,
    ctaUrl,
    imageUrl: resolveUrl(recipe.origin, getByDotPath(rawItem, map.imageUrl)),
    sourceUrl: recipe.execution.endpoint,
  };
}

function loadRecipe(recipeId, recipesRoot = join(REPO_ROOT, "recipes")) {
  const recipeDir = join(recipesRoot, recipeId);
  const raw = readFileSync(join(recipeDir, "recipe.json"), "utf8");
  return { recipe: validateRecipe(JSON.parse(raw)), recipeDir };
}

function resolvePageCount(recipe, payload) {
  const pag = recipe.execution.pagination ?? {};
  const perPage = recipe.execution.typesense?.perPage ?? pag.perPage;
  if (pag.pageCountPath) {
    const detected = Number(getByDotPath(payload, pag.pageCountPath));
    if (Number.isFinite(detected) && detected > 0) return detected;
  }
  if (pag.totalResultsPath && perPage > 0) {
    const total = Number(getByDotPath(payload, pag.totalResultsPath));
    if (Number.isFinite(total) && total > 0) return Math.ceil(total / perPage);
  }
  return null;
}

function collectPagesFromPayloads(recipe, payloads) {
  const seen = new Set();
  const items = [];
  let pageCount = null;

  for (let idx = 0; idx < payloads.length; idx += 1) {
    const payload = payloads[idx];
    if (pageCount === null) {
      pageCount = resolvePageCount(recipe, payload);
    }
    const rawItems = getByDotPath(payload, recipe.responseMap.itemsPath) ?? [];
    for (const rawItem of rawItems) {
      const normalized = normalizeRecipeItem(recipe, rawItem);
      if (normalized?.platformListingId && !seen.has(normalized.platformListingId)) {
        seen.add(normalized.platformListingId);
        items.push(normalized);
      }
    }
    if (pageCount !== null && idx + 1 >= pageCount) break;
  }

  return { items, pagesRead: Math.min(payloads.length, pageCount ?? payloads.length), pageCount };
}

export function runRecipeFixture(recipeId, recipesRoot = join(REPO_ROOT, "recipes")) {
  const { recipe, recipeDir } = loadRecipe(recipeId, recipesRoot);
  const fixturesDir = join(recipeDir, "fixtures");
  const files = readdirSync(fixturesDir)
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const payloads = files.map((file) => JSON.parse(readFileSync(join(fixturesDir, file), "utf8")));
  return collectPagesFromPayloads(recipe, payloads);
}

function defaultSleep(ms) {
  return new Promise((resolveTimer) => setTimeout(resolveTimer, ms));
}

function resolveTrustedTypesenseOrigin(recipe, rawHost) {
  let parsed;
  try {
    parsed = new URL(rawHost);
  } catch {
    throw new Error(`Recipe ${recipe.id} bootstrap returned invalid Typesense host URL`);
  }
  assertAllowedSourceUrl(parsed.toString(), "bootstrap.host");
  const expectedHostname = new URL(recipe.execution.endpoint).hostname.toLowerCase();
  const hostLower = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:" || (hostLower !== expectedHostname && !hostLower.endsWith(`.${expectedHostname}`))) {
    throw new Error(`Recipe ${recipe.id} bootstrap returned untrusted Typesense host: ${parsed.hostname}`);
  }
  return parsed.origin;
}

async function runTypesenseRecipeLive(recipe, fetchImpl, sleepImpl) {
  const bootstrap = recipe.execution.bootstrap;
  if (!bootstrap?.url) throw new Error(`Recipe ${recipe.id} requires execution.bootstrap.url`);
  const htmlRes = await fetchImpl(bootstrap.url, {
    headers: { accept: "text/html" },
    signal: AbortSignal.timeout(RECIPE_FETCH_TIMEOUT_MS),
  });
  if (!htmlRes.ok) throw new Error(`Recipe ${recipe.id} bootstrap HTTP ${htmlRes.status}`);
  const cfg = extractPreloadedJson(await htmlRes.text(), bootstrap.configVar);
  const rawHost = String(getByDotPath(cfg, bootstrap.hostPath) ?? "").trim();
  const collection = String(getByDotPath(cfg, bootstrap.collectionPath) ?? "").trim();
  const apiKey = String(getByDotPath(cfg, bootstrap.apiKeyPath) ?? "").trim();
  if (!rawHost || !collection || !apiKey) {
    throw new Error(`Recipe ${recipe.id} bootstrap missing Typesense host, collection, or apiKey`);
  }
  const searchOrigin = resolveTrustedTypesenseOrigin(recipe, rawHost);
  const searchUrl = new URL("/multi_search?use_cache=true", searchOrigin).toString();

  const ts = recipe.execution.typesense ?? {};
  const pag = recipe.execution.pagination ?? {};
  const startPage = pag.startPage ?? 1;
  const perPage = ts.perPage ?? pag.perPage ?? 100;
  const pauseMs = recipe.execution.pauseMs ?? 400;
  const payloads = [];
  let page = startPage;
  let maxPages = startPage;

  while (page <= maxPages) {
    // Typesense /multi_search accepts JSON with text/plain (matching the browser client to avoid CORS preflight).
    const res = await fetchImpl(searchUrl, {
      method: "POST",
      headers: { "content-type": "text/plain", "x-typesense-api-key": apiKey },
      signal: AbortSignal.timeout(RECIPE_FETCH_TIMEOUT_MS),
      body: JSON.stringify({
        searches: [
          {
            collection,
            q: ts.query ?? "*",
            per_page: perPage,
            page,
            filter_by: ts.filterBy,
            group_by: ts.groupBy,
            group_limit: ts.groupLimit ?? 1,
            sort_by: ts.sortBy,
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Recipe ${recipe.id} Typesense HTTP ${res.status} on page ${page}`);
    const payload = await res.json();
    payloads.push(payload);
    if (page === startPage) {
      const detected = resolvePageCount(recipe, payload);
      if (detected) maxPages = startPage + detected - 1;
    }
    page += 1;
    if (page <= maxPages && pauseMs > 0) await sleepImpl(pauseMs);
  }
  return collectPagesFromPayloads(recipe, payloads);
}

export async function runRecipeLive(recipeId, options = {}) {
  const recipesRoot = options.recipesRoot ?? join(REPO_ROOT, "recipes");
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? defaultSleep;
  const { recipe } = loadRecipe(recipeId, recipesRoot);
  if (recipe.execution.defaultTransport === "typesense_multi_search") {
    return runTypesenseRecipeLive(recipe, fetchImpl, sleepImpl);
  }
  const pag = recipe.execution.pagination ?? {};
  const startPage = pag.startPage ?? 1;
  const pauseMs = recipe.execution.pauseMs ?? 500;
  const payloads = [];
  let page = startPage;
  let maxPages = startPage;

  while (page <= maxPages) {
    const url = new URL(recipe.execution.endpoint);
    if (pag.pageParam) url.searchParams.set(pag.pageParam, String(page));
    const res = await fetchImpl(url.toString(), { method: recipe.execution.method ?? "GET" });
    if (!res.ok) throw new Error(`Recipe ${recipeId} HTTP ${res.status} on page ${page}`);
    const payload = await res.json();
    payloads.push(payload);
    if (page === startPage) {
      const detected = resolvePageCount(recipe, payload);
      if (detected) maxPages = startPage + detected - 1;
    }
    page += 1;
    if (page <= maxPages && pauseMs > 0) {
      await sleepImpl(pauseMs);
    }
  }

  return collectPagesFromPayloads(recipe, payloads);
}

function parseCliArgs(argv) {
  const opts = { mode: null, recipeId: null, out: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--fixture" && argv[i + 1]) {
      opts.mode = "fixture";
      i += 1;
      opts.recipeId = argv[i];
    } else if (argv[i] === "--live" && argv[i + 1]) {
      opts.mode = "live";
      i += 1;
      opts.recipeId = argv[i];
    } else if (argv[i] === "--out" && argv[i + 1]) {
      i += 1;
      opts.out = argv[i];
    }
  }
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.mode || !opts.recipeId) {
    console.error("Usage: node scripts/recipes/run-recipe.mjs (--fixture|--live) <recipe-id> [--out <file.jsonl>]");
    process.exit(1);
  }
  const result = opts.mode === "fixture" ? runRecipeFixture(opts.recipeId) : await runRecipeLive(opts.recipeId);
  if (opts.out) {
    writeFileSync(opts.out, `${result.items.map((item) => JSON.stringify(item)).join("\n")}\n`, "utf8");
  }
  console.log(
    `Recipe ${opts.recipeId} (${opts.mode}): ${result.items.length} unique items across ${result.pagesRead} page(s)`,
  );
}
