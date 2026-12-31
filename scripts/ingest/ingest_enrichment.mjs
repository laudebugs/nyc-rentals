#!/usr/bin/env node
/**
 * Builds chunked SQL seed files for enrichment tables:
 * direct-leasing policies, building leasing portals, affordable/NYCHA/NYCHDC pathways,
 * and ACRIS deed freshness / amenities.
 *
 * Usage:
 *   node scripts/ingest/ingest_enrichment.mjs --research-dir <path> --out-dir <path> [--reference-date YYYY-MM-DD]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertAllowedSourceUrl, parseNoticeText } from "../recipes/run-recipe.mjs";
import { MIN_RESIDENTIAL_UNITS, normalizeBorough } from "./pluto_geo.mjs";
import {
  getDefaultResearchDir,
  normalizeEntityName,
  parseIsoDate,
  parseOptionalInt,
  readJsonl,
  readJsonlIfExists,
  sqlValue,
  stableId,
  subtractMonthsIso,
  writeSqlChunks,
} from "./sql-helpers.mjs";

const NEW_DEED_WINDOW_MONTHS = 18;
const DEFAULT_REFERENCE_DATE = "2026-12-31";

/** 62 for "62 or older". */
function readLeadingNumber(text) {
  return Number.parseInt(text, 10) || null;
}

function toOptionalSqlBool(value) {
  if (typeof value !== "boolean") return null;
  return value ? 1 : 0;
}

function assertHttpSourceUrl(rawUrl, context = "sourceUrl") {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) {
    throw new Error(`Missing required ${context}`);
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${context}: ${trimmed}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported protocol in ${context}: ${trimmed}`);
  }
  assertAllowedSourceUrl(trimmed, context);
  return trimmed;
}

function validateRecordUrls(record, fields) {
  for (const field of fields) {
    if (record?.[field]) {
      assertAllowedSourceUrl(record[field], field);
    }
  }
}

function resolveCandidateBbl(item, validBbls) {
  const candidates = [item.billingBbl, item.bbl].map((val) => (val ? String(val).trim() : null)).filter(Boolean);
  if (!validBbls) return candidates[0] ?? null;
  for (const candidate of candidates) {
    if (validBbls.has(candidate)) return candidate;
  }
  return null;
}

export function transformDirectLandlord(row, retrievedOn = DEFAULT_REFERENCE_DATE) {
  const sourceUrl = assertHttpSourceUrl(row?.sourceUrl, "sourceUrl");
  validateRecordUrls(row, ["leasingUrl", "accessibilityUrl"]);
  const policy = row.applicationPolicy ?? {};
  validateRecordUrls(policy, ["policySourceUrl"]);

  const entityName = String(row.entityName ?? "").trim();
  if (!entityName) throw new Error("Direct landlord record missing entityName");

  return {
    policy_id: stableId("pol", entityName.toLowerCase()),
    entity_name: entityName,
    aliases_json: row.aliases?.length ? JSON.stringify(row.aliases) : null,
    direct_leasing: row.directLeasing === false ? 0 : 1,
    leasing_phone: row.leasingPhone ? String(row.leasingPhone).trim() : null,
    leasing_email: row.leasingEmail ? String(row.leasingEmail).trim().toLowerCase() : null,
    leasing_url: row.leasingUrl ? String(row.leasingUrl).trim() : null,
    accessibility_url: row.accessibilityUrl ? String(row.accessibilityUrl).trim() : null,
    income_multiple: policy.incomeMultiple ? String(policy.incomeMultiple).trim() : null,
    guarantor_policy: policy.guarantorPolicy ? String(policy.guarantorPolicy).trim() : null,
    application_fee: policy.applicationFee ? String(policy.applicationFee).trim() : null,
    pet_policy: policy.petPolicy ? String(policy.petPolicy).trim() : null,
    required_docs_json: policy.requiredDocs?.length ? JSON.stringify(policy.requiredDocs) : null,
    source_url: sourceUrl,
    policy_source_url: policy.policySourceUrl ? String(policy.policySourceUrl).trim() : null,
    retrieved_on: row.retrievedOn ?? retrievedOn,
  };
}

export function transformLeasingPortal(row, validBbls = null, retrievedOn = DEFAULT_REFERENCE_DATE) {
  validateRecordUrls(row, ["portalUrl", "sourceUrl"]);
  const portalUrl = String(row.portalUrl ?? "").trim();
  if (!portalUrl) throw new Error("Leasing portal record missing portalUrl");

  const matchedBbl = resolveCandidateBbl(row, validBbls);

  return {
    portal_id: stableId("prt", `${matchedBbl ?? row.addressRaw ?? ""}|${portalUrl}`),
    bbl: matchedBbl,
    address_raw: row.addressRaw ? String(row.addressRaw).trim() : null,
    portal_url: portalUrl,
    portal_type: row.portalType ? String(row.portalType).trim() : null,
    firm_name: row.firmName ? String(row.firmName).trim() : null,
    match_confidence: row.matchConfidence ? String(row.matchConfidence).trim() : null,
    retrieved_on: row.retrievedOn ?? retrievedOn,
  };
}

function emptyAffordablePathway(overrides) {
  return {
    pathway_id: "",
    bbl: null,
    pathway_kind: "production",
    project_name: null,
    address_raw: null,
    borough: null,
    zip: null,
    is_mitchell_lama: 0,
    is_housing_connect_pql: 0,
    nychdc_rerental: 0,
    is_nycha: 0,
    nycha_privately_managed: 0,
    extended_affordability: 0,
    eli_units: null,
    vli_units: null,
    li_units: null,
    mi_units: null,
    mid_units: null,
    studio_units: null,
    br1_units: null,
    br2_units: null,
    br3_units: null,
    br4plus_units: null,
    total_affordable_units: null,
    lottery_url: null,
    lottery_end_date: null,
    open_now: 0,
    waiting_list: 0,
    income_min: null,
    income_max: null,
    rent_min: null,
    rent_max: null,
    bed_sizes: null,
    min_age: null,
    adapted_for: null,
    reserved_for: null,
    apply_email: null,
    apply_phone: null,
    notice_month: null,
    notice_pdf_url: null,
    source_url: null,
    retrieved_on: DEFAULT_REFERENCE_DATE,
    ...overrides,
  };
}

function sumOptionalInts(...values) {
  const nums = values.map(parseOptionalInt).filter((n) => n !== null);
  return nums.length ? nums.reduce((acc, n) => acc + n, 0) : null;
}

function transformOpenLotteryRow(row, matchedBbl, addressRaw, referenceDate, retrievedOn) {
  const endDate = parseIsoDate(row.lottery_end_date);
  if (endDate && endDate < referenceDate) {
    return null;
  }
  if (!row.lottery_id) throw new Error(`Open lottery without a lottery_id: ${row.lottery_name ?? addressRaw}`);
  return emptyAffordablePathway({
    // The Worker's daily pipeline (src/worker/ingest/pipelines.ts) updates the row by this ID.
    pathway_id: `hc:${row.lottery_id}`,
    bbl: matchedBbl,
    pathway_kind: "open-lottery",
    project_name: row.lottery_name ? String(row.lottery_name).trim() : null,
    address_raw: addressRaw,
    borough: row.borough ? normalizeBorough(row.borough) : null,
    zip: row.address_zipcode ? String(row.address_zipcode).trim() : null,
    eli_units: parseOptionalInt(row.applied_income_ami_ext_low),
    vli_units: parseOptionalInt(row.applied_income_ami_very_low),
    li_units: parseOptionalInt(row.applied_income_ami_low),
    mi_units: parseOptionalInt(row.applied_income_ami_moderate),
    mid_units: parseOptionalInt(row.applied_income_ami_middle),
    studio_units: parseOptionalInt(row.unit_distribution_studio),
    br1_units: parseOptionalInt(row.unit_distribution_1bed),
    br2_units: parseOptionalInt(row.unit_distribution_2bed),
    br3_units: parseOptionalInt(row.unit_distribution_3bed),
    br4plus_units: parseOptionalInt(row.unit_distribution_4bed),
    total_affordable_units: parseOptionalInt(row.unit_count),
    lottery_url: `https://housingconnect.nyc.gov/PublicWeb/details/${row.lottery_id}`,
    lottery_end_date: endDate,
    open_now: 1,
    waiting_list: 0,
    source_url: row.sourceUrl ?? null,
    retrieved_on: retrievedOn,
  });
}

const UNIT_COUNT_COLUMNS = [
  "eli_units",
  "vli_units",
  "li_units",
  "mi_units",
  "mid_units",
  "studio_units",
  "br1_units",
  "br2_units",
  "br3_units",
  "br4plus_units",
  "total_affordable_units",
];

/**
 * `affordable-buildings.jsonl` has a lottery once for each of its buildings. The Worker reads another dataset, with one
 * row per lottery, so a lottery gets one row here too, with the units of its buildings added up. A lottery with several
 * buildings has no single address, ZIP or BBL, so those become null where they differ.
 */
export function mergeLotteryBuildings(buildingRows) {
  const lotteryById = new Map();
  for (const building of buildingRows) {
    const lottery = lotteryById.get(building.pathway_id);
    if (!lottery) {
      lotteryById.set(building.pathway_id, { ...building });
      continue;
    }
    for (const column of UNIT_COUNT_COLUMNS) {
      lottery[column] = sumOptionalInts(lottery[column], building[column]);
    }
    for (const column of ["bbl", "address_raw", "zip"]) {
      if (lottery[column] !== building[column]) lottery[column] = null;
    }
  }
  return [...lotteryById.values()];
}

function transformProductionRow(row, rawBbl, addressRaw, retrievedOn) {
  if (!rawBbl && !addressRaw) return null;
  const br4plus = sumOptionalInts(row._4_br_units, row._5_br_units, row._6_br_units);
  return emptyAffordablePathway({
    pathway_id: stableId("prd", `${rawBbl ?? addressRaw}|${row.project_id ?? row.building_id ?? ""}`),
    bbl: rawBbl,
    pathway_kind: "production",
    project_name: row.project_name ? String(row.project_name).trim() : null,
    address_raw: addressRaw,
    borough: row.borough ? normalizeBorough(row.borough) : null,
    zip: row.postcode ? String(row.postcode).trim() : null,
    extended_affordability: String(row.extended_affordability_status ?? "").toLowerCase() === "yes" ? 1 : 0,
    eli_units: parseOptionalInt(row.extremely_low_income_units),
    vli_units: parseOptionalInt(row.very_low_income_units),
    li_units: parseOptionalInt(row.low_income_units),
    mi_units: parseOptionalInt(row.moderate_income_units),
    mid_units: parseOptionalInt(row.middle_income_units),
    studio_units: parseOptionalInt(row.studio_units),
    br1_units: parseOptionalInt(row._1_br_units),
    br2_units: parseOptionalInt(row._2_br_units),
    br3_units: parseOptionalInt(row._3_br_units),
    br4plus_units: br4plus,
    total_affordable_units: parseOptionalInt(row.all_counted_units ?? row.counted_rental_units),
    open_now: 0,
    waiting_list: 0,
    source_url: row.sourceUrl ?? null,
    retrieved_on: retrievedOn,
  });
}

export function transformAffordableRow(row, options = {}) {
  validateRecordUrls(row, ["sourceUrl", "lotteryUrl"]);
  const referenceDate = options.referenceDate ?? DEFAULT_REFERENCE_DATE;
  const retrievedOn = row.retrievedOn ?? referenceDate;
  const rawBbl = row.bbl ? String(row.bbl).trim() : null;
  const matchedBbl = resolveCandidateBbl(row, options.validBbls ?? null);
  const addressRaw = [row.house_number, row.street_name].filter(Boolean).join(" ").trim() || null;

  if (row.recordType === "open-lottery") {
    return transformOpenLotteryRow(row, matchedBbl, addressRaw, referenceDate, retrievedOn);
  }
  if (row.recordType === "production") {
    // Keep every HPD production BBL searchable regardless of unit count without inventing a buildings row.
    return transformProductionRow(row, rawBbl, addressRaw, retrievedOn);
  }
  return null;
}

export function transformNychaRows(rows, retrievedOn = DEFAULT_REFERENCE_DATE) {
  const byBbl = new Map();
  for (const row of rows) {
    validateRecordUrls(row, ["sourceUrl"]);
    const rawBbl = row.bbl ? String(row.bbl).trim() : null;
    if (!rawBbl) continue;

    const existing = byBbl.get(rawBbl);
    const isPrivate =
      String(row.privately_managed ?? "")
        .trim()
        .toUpperCase() === "YES";
    if (!existing) {
      byBbl.set(
        rawBbl,
        emptyAffordablePathway({
          pathway_id: stableId("nycha", rawBbl),
          bbl: rawBbl,
          pathway_kind: "nycha",
          project_name: row.development ? String(row.development).trim() : null,
          address_raw: row.address ? String(row.address).trim() : null,
          borough: row.borough ? normalizeBorough(row.borough) : null,
          zip: row.zip_code ? String(row.zip_code).trim() : null,
          is_nycha: 1,
          nycha_privately_managed: isPrivate ? 1 : 0,
          source_url: row.sourceUrl ?? null,
          retrieved_on: row.retrievedOn ?? retrievedOn,
        }),
      );
    } else if (isPrivate) {
      existing.nycha_privately_managed = 1;
    }
  }
  return [...byBbl.values()];
}

/** Turns ["1-Bedroom", "Studio"] into "|0|1|", the form the API filters on. */
function encodeBedSizes(bedOptions) {
  const sizes = (bedOptions ?? [])
    .map((option) => (/studio/i.test(option) ? 0 : Number.parseInt(option, 10)))
    .filter(Number.isInteger);
  return sizes.length ? `|${[...new Set(sizes)].sort((a, b) => a - b).join("|")}|` : null;
}

function resolveNoticeFields(item, noticeText) {
  if (noticeText !== undefined && noticeText !== null) {
    return parseNoticeText(noticeText, item.accessibility);
  }
  // Never mark an unverified re-rental open unless its notice explicitly confirmed availability.
  return {
    open_now: item.openNow === true ? 1 : 0,
    waiting_list: item.waitingList === true ? 1 : 0,
    income_min: parseOptionalInt(item.incomeMin),
    income_max: parseOptionalInt(item.incomeMax),
    reserved_for: item.reservedFor ? String(item.reservedFor).trim() : null,
    apply_email: item.applyEmail ? String(item.applyEmail).trim().toLowerCase() : null,
    apply_phone: item.applyPhone ? String(item.applyPhone).trim() : null,
    notice_month: item.noticeMonth ? String(item.noticeMonth).trim() : null,
  };
}

export function transformNychdcRerental(item, options = {}) {
  validateRecordUrls(item, ["sourceUrl", "pdfUrl", "listingUrl", "applyUrl", "ctaUrl"]);
  const matchedBbl = resolveCandidateBbl(item, options.validBbls ?? null);
  const notice = resolveNoticeFields(item, options.noticeText);

  return emptyAffordablePathway({
    pathway_id: stableId("hdc", item.listingKey ?? item.platformListingId ?? item.addressRaw ?? ""),
    bbl: matchedBbl,
    pathway_kind: "nychdc-rerental",
    project_name: item.displayName ?? item.buildingName ?? item.title ?? null,
    address_raw: item.addressRaw ? String(item.addressRaw).trim() : null,
    borough: item.borough ? normalizeBorough(item.borough) : null,
    zip: item.zip ? String(item.zip).trim() : null,
    nychdc_rerental: 1,
    lottery_url: item.applyUrl ?? item.ctaUrl ?? item.pdfUrl ?? item.listingUrl ?? null,
    open_now: notice.open_now,
    waiting_list: notice.waiting_list,
    income_min: notice.income_min,
    income_max: notice.income_max,
    rent_min: parseOptionalInt(item.rentMin),
    rent_max: parseOptionalInt(item.rentMax),
    bed_sizes: encodeBedSizes(item.bedOptions),
    min_age: item.minAge ?? readLeadingNumber(item.ageRestriction),
    adapted_for: item.adaptedFor ?? item.accessibility ?? null,
    reserved_for: notice.reserved_for,
    apply_email: notice.apply_email,
    apply_phone: notice.apply_phone,
    notice_month: notice.notice_month,
    notice_pdf_url: item.pdfUrl ?? item.listingUrl ?? null,
    source_url: item.sourceUrl ?? "https://www.nychdc.com/api/re-rentals",
    retrieved_on: item.retrievedOn ?? options.retrievedOn ?? DEFAULT_REFERENCE_DATE,
  });
}

export function transformAffordableManager(row, retrievedOn = DEFAULT_REFERENCE_DATE) {
  validateRecordUrls(row, ["sourceUrl", "website"]);
  const firmName = String(row.firmName ?? "").trim();
  if (!firmName) return null;

  const isMitchellLama = row.list === "mitchell-lama-managers";
  const isPql = row.list === "marketing-agent-pql";
  if (!isMitchellLama && !isPql) return null;

  // Omit named-person email addresses to avoid storing personal PII in public records.
  let email = null;
  if (row.emailType !== "named-person" && row.email) {
    email = String(row.email).trim().toLowerCase();
  }

  return emptyAffordablePathway({
    pathway_id: stableId(isMitchellLama ? "mlm" : "pql", firmName.toLowerCase()),
    bbl: null,
    pathway_kind: isMitchellLama ? "mitchell-lama-manager" : "housing-connect-pql",
    project_name: firmName,
    address_raw: row.address ? String(row.address).trim() : null,
    is_mitchell_lama: isMitchellLama ? 1 : 0,
    is_housing_connect_pql: isPql ? 1 : 0,
    apply_email: email,
    apply_phone: row.phone ? String(row.phone).trim() : null,
    source_url: row.sourceUrl ?? null,
    retrieved_on: row.retrievedOn ?? retrievedOn,
  });
}

export function computeFreshnessRow(acrisRow, buildingRow = null, options = {}) {
  validateRecordUrls(acrisRow, ["sourceUrl", "dpsDocUrl"]);
  const bbl = String(acrisRow.bbl ?? "").trim();
  if (!bbl) return null;

  const referenceDate = options.referenceDate ?? DEFAULT_REFERENCE_DATE;
  const lastDeedDate = parseIsoDate(acrisRow.lastDeedDate);
  const cutoffDate = subtractMonthsIso(referenceDate, NEW_DEED_WINDOW_MONTHS);
  const newDeedFlag = lastDeedDate && lastDeedDate >= cutoffDate ? 1 : 0;

  const hpdRegDate = parseIsoDate(
    buildingRow?.hpd_last_registration_date ?? buildingRow?.hpdRegistration?.lastRegistrationDate,
  );
  const hpdEndDate = parseIsoDate(
    buildingRow?.hpd_registration_end_date ?? buildingRow?.hpdRegistration?.registrationEndDate,
  );
  const deedNewerThanHpd = Boolean(lastDeedDate && hpdRegDate && lastDeedDate > hpdRegDate);
  const registrationExpired = Boolean(hpdEndDate && hpdEndDate < referenceDate);
  const hpdStaleFlag = deedNewerThanHpd || registrationExpired ? 1 : 0;

  return {
    bbl,
    amenities_json: options.amenities?.length ? JSON.stringify(options.amenities) : null,
    last_deed_date: lastDeedDate,
    deed_document_id: acrisRow.documentId ? String(acrisRow.documentId).trim() : null,
    hpd_stale_flag: hpdStaleFlag,
    new_deed_flag: newDeedFlag,
    dps_submetered: toOptionalSqlBool(acrisRow.dpsSubmetered),
    dps_doc_url: acrisRow.dpsDocUrl ? String(acrisRow.dpsDocUrl).trim() : null,
    source_url: acrisRow.sourceUrl ? String(acrisRow.sourceUrl).trim() : null,
    retrieved_on: acrisRow.retrievedOn ?? referenceDate,
  };
}

/** A firm's name without the words that city records write in many ways, like the API compares names. */
function comparableFirmName(name) {
  return normalizeEntityName(name)
    .replace(/\b(MANAGEMENT|MGMT|PROPERTIES|REALTY)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The buildings whose registered agent or leasing page belongs to a manager with a phone or an email. */
export function findBuildingsWithManagerContact(policies, portals, buildings) {
  const reachable = new Set(
    policies
      .filter((policy) => policy.leasing_phone || policy.leasing_email)
      .flatMap((policy) => [policy.entity_name, ...JSON.parse(policy.aliases_json ?? "[]")])
      .map(comparableFirmName)
      .filter(Boolean),
  );
  const isReachable = (name) => reachable.has(comparableFirmName(name));
  const found = new Set(portals.filter((portal) => portal.bbl && isReachable(portal.firm_name)).map(({ bbl }) => bbl));
  for (const { bbl, contacts = [] } of buildings) {
    const agents = contacts.filter((contact) => contact.type === "Agent");
    if (agents.some((agent) => isReachable(agent.businessName || agent.name))) found.add(String(bbl));
  }
  return [...found].sort();
}

function writeManagerContacts(outDir, bbls) {
  if (bbls.length === 0) return;
  const list = bbls.map(sqlValue).join(", ");
  writeFileSync(
    join(outDir, "14-manager-contacts-000.sql"),
    `UPDATE buildings SET has_direct_contact = 1 WHERE bbl IN (${list});\n`,
  );
}

function parseCliArgs(argv) {
  const opts = {
    researchDir: getDefaultResearchDir(),
    outDir: ".wrangler/seed",
    referenceDate: DEFAULT_REFERENCE_DATE,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--research-dir" && argv[i + 1]) {
      i += 1;
      opts.researchDir = argv[i];
    } else if (argv[i] === "--out-dir" && argv[i + 1]) {
      i += 1;
      opts.outDir = argv[i];
    } else if (argv[i] === "--reference-date" && argv[i + 1]) {
      i += 1;
      opts.referenceDate = argv[i];
    }
  }
  return opts;
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const enrichDir = join(opts.researchDir, "data/enrichment");
  mkdirSync(opts.outDir, { recursive: true });

  const buildingIndex = new Map();
  for await (const row of readJsonl(join(opts.researchDir, "data/building-universe.jsonl"))) {
    if (Number(row.unitsRes ?? 0) >= MIN_RESIDENTIAL_UNITS) {
      buildingIndex.set(String(row.bbl), row);
    }
  }
  const validBbls = new Set(buildingIndex.keys());

  const policies = (await readJsonlIfExists(join(enrichDir, "direct-landlords.jsonl"))).map((r) =>
    transformDirectLandlord(r, opts.referenceDate),
  );
  const portals = (await readJsonlIfExists(join(enrichDir, "building-leasing-portals.jsonl"))).map((r) =>
    transformLeasingPortal(r, validBbls, opts.referenceDate),
  );

  const noticeTextByKey = new Map();
  for (const row of await readJsonlIfExists(join(enrichDir, "nychdc-notice-text.jsonl"))) {
    const key = row.listingKey ?? row.platformListingId;
    if (key && row.noticeText) noticeTextByKey.set(String(key), String(row.noticeText));
  }

  const pathways = [];
  const lotteryBuildings = [];
  for (const row of await readJsonlIfExists(join(enrichDir, "affordable-buildings.jsonl"))) {
    const transformed = transformAffordableRow(row, { validBbls, referenceDate: opts.referenceDate });
    if (transformed?.pathway_kind === "open-lottery") lotteryBuildings.push(transformed);
    else if (transformed) pathways.push(transformed);
  }
  pathways.push(
    ...mergeLotteryBuildings(lotteryBuildings),
    ...transformNychaRows(await readJsonlIfExists(join(enrichDir, "nycha-bbls.jsonl")), opts.referenceDate),
  );

  // Facts read by hand from the notices replace the row's own. Where the notice text was collected, it still decides
  // openings, income limits and contacts.
  const { notices } = JSON.parse(readFileSync(new URL("./nychdc-notice-facts.json", import.meta.url), "utf8"));
  const noticeFactsByKey = new Map(notices.map((facts) => [facts.listingKey, facts]));

  const amenitiesByBbl = new Map();
  for (const row of await readJsonlIfExists(join(enrichDir, "nychdc-rerentals.jsonl"))) {
    const item = { ...row, ...noticeFactsByKey.get(row.listingKey) };
    const noticeText = noticeTextByKey.get(item.listingKey) ?? noticeTextByKey.get(item.platformListingId);
    const pathway = transformNychdcRerental(item, { validBbls, noticeText, retrievedOn: opts.referenceDate });
    pathways.push(pathway);
    if (pathway.bbl && item.amenities?.length) {
      amenitiesByBbl.set(pathway.bbl, item.amenities);
    }
  }
  for (const file of ["mitchell-lama-managers.jsonl", "housing-connect-pql.jsonl"]) {
    for (const row of await readJsonlIfExists(join(enrichDir, file))) {
      const transformed = transformAffordableManager(row, opts.referenceDate);
      if (transformed) pathways.push(transformed);
    }
  }

  const dpsByBbl = new Map();
  for (const row of await readJsonlIfExists(join(enrichDir, "dps-submetering.jsonl"))) {
    if (row.bbl) dpsByBbl.set(String(row.bbl).trim(), row);
  }

  const freshnessByBbl = new Map();
  for (const row of await readJsonlIfExists(join(enrichDir, "acris-last-deed.jsonl"))) {
    const bbl = String(row.bbl ?? "").trim();
    if (!validBbls.has(bbl)) continue;
    const dps = dpsByBbl.get(bbl);
    const merged = dps ? { ...row, dpsSubmetered: dps.dpsSubmetered, dpsDocUrl: dps.dpsDocUrl } : row;
    const computed = computeFreshnessRow(merged, buildingIndex.get(bbl), {
      referenceDate: opts.referenceDate,
      amenities: amenitiesByBbl.get(bbl),
    });
    if (computed) freshnessByBbl.set(bbl, computed);
  }
  for (const [bbl, amenities] of amenitiesByBbl.entries()) {
    if (!freshnessByBbl.has(bbl)) {
      const computed = computeFreshnessRow({ bbl }, buildingIndex.get(bbl), {
        referenceDate: opts.referenceDate,
        amenities,
      });
      if (computed) freshnessByBbl.set(bbl, computed);
    }
  }

  const freshness = [...freshnessByBbl.values()];
  writeSqlChunks(opts.outDir, "10-portals", "building_leasing_portals", portals);
  writeSqlChunks(opts.outDir, "11-policies", "entity_application_policies", policies);
  writeSqlChunks(opts.outDir, "12-affordable", "affordable_pathways", pathways);
  writeSqlChunks(opts.outDir, "13-freshness", "building_attributes_and_freshness", freshness);
  writeManagerContacts(opts.outDir, findBuildingsWithManagerContact(policies, portals, buildingIndex.values()));

  console.log(
    `Enrichment seed ready in ${opts.outDir}: ${policies.length} policies, ${portals.length} portals, ${pathways.length} affordable pathways, ${freshness.length} freshness rows`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
