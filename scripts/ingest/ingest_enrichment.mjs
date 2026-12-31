#!/usr/bin/env node
/**
 * Builds chunked SQL seed files for R2b enrichment tables:
 * direct-leasing policies, building leasing portals, affordable/NYCHA/NYCHDC pathways,
 * and ACRIS deed freshness / amenities.
 *
 * Usage:
 *   node scripts/ingest/ingest_enrichment.mjs --research-dir <path> --out-dir <path> [--reference-date YYYY-MM-DD]
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertAllowedSourceUrl, parseNoticeText } from "../recipes/run-recipe.mjs";
import { normalizeBorough } from "./pluto_geo.mjs";
import { buildInsertSql, readJsonl } from "./sql-helpers.mjs";

const CHUNK_SIZE = 2000;
const NEW_DEED_WINDOW_MONTHS = 18;
const DEFAULT_REFERENCE_DATE = "2026-12-31";

function stableId(prefix, key) {
  return `${prefix}_${createHash("sha256").update(String(key)).digest("hex").slice(0, 12)}`;
}

function parseIntOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : null;
}

function parseIsoDate(raw) {
  if (!raw) return null;
  const match = String(raw)
    .trim()
    .match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function subtractMonthsIso(referenceDate, months) {
  const [year, month, day] = referenceDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 - months, day));
  return date.toISOString().slice(0, 10);
}

function validateRecordUrls(record, fields) {
  for (const field of fields) {
    if (record?.[field]) {
      assertAllowedSourceUrl(record[field], field);
    }
  }
}

export function transformDirectLandlord(row, retrievedOn = DEFAULT_REFERENCE_DATE) {
  validateRecordUrls(row, ["sourceUrl", "leasingUrl", "accessibilityUrl"]);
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
    source_url: String(row.sourceUrl ?? "").trim(),
    policy_source_url: policy.policySourceUrl ? String(policy.policySourceUrl).trim() : null,
    retrieved_on: row.retrievedOn ?? retrievedOn,
  };
}

export function transformLeasingPortal(row, validBbls = null, retrievedOn = DEFAULT_REFERENCE_DATE) {
  validateRecordUrls(row, ["portalUrl", "sourceUrl"]);
  const portalUrl = String(row.portalUrl ?? "").trim();
  if (!portalUrl) throw new Error("Leasing portal record missing portalUrl");

  const rawBbl = row.bbl ? String(row.bbl).trim() : null;
  const matchedBbl = rawBbl && (!validBbls || validBbls.has(rawBbl)) ? rawBbl : null;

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
  const nums = values.map(parseIntOrNull).filter((n) => n !== null);
  return nums.length ? nums.reduce((acc, n) => acc + n, 0) : null;
}

export function transformAffordableRow(row, options = {}) {
  validateRecordUrls(row, ["sourceUrl", "lotteryUrl"]);
  const referenceDate = options.referenceDate ?? DEFAULT_REFERENCE_DATE;
  const retrievedOn = row.retrievedOn ?? referenceDate;
  const rawBbl = row.bbl ? String(row.bbl).trim() : null;
  const validBbls = options.validBbls ?? null;
  const matchedBbl = rawBbl && (!validBbls || validBbls.has(rawBbl)) ? rawBbl : null;
  const addressRaw = [row.house_number, row.street_name].filter(Boolean).join(" ").trim() || null;

  if (row.recordType === "open-lottery") {
    const endDate = parseIsoDate(row.lottery_end_date);
    if (endDate && endDate < referenceDate) {
      return null;
    }
    const lotteryId = String(row.lottery_id ?? `${rawBbl ?? addressRaw}`);
    return emptyAffordablePathway({
      pathway_id: stableId("lot", `${lotteryId}|${rawBbl ?? ""}`),
      bbl: matchedBbl,
      pathway_kind: "open-lottery",
      project_name: row.lottery_name ? String(row.lottery_name).trim() : null,
      address_raw: addressRaw,
      borough: row.borough ? normalizeBorough(row.borough) : null,
      zip: row.address_zipcode ? String(row.address_zipcode).trim() : null,
      eli_units: parseIntOrNull(row.applied_income_ami_ext_low),
      vli_units: parseIntOrNull(row.applied_income_ami_very_low),
      li_units: parseIntOrNull(row.applied_income_ami_low),
      mi_units: parseIntOrNull(row.applied_income_ami_moderate),
      mid_units: parseIntOrNull(row.applied_income_ami_middle),
      studio_units: parseIntOrNull(row.unit_distribution_studio),
      br1_units: parseIntOrNull(row.unit_distribution_1bed),
      br2_units: parseIntOrNull(row.unit_distribution_2bed),
      br3_units: parseIntOrNull(row.unit_distribution_3bed),
      total_affordable_units: parseIntOrNull(row.unit_count),
      lottery_url: row.lottery_id
        ? `https://housingconnect.nyc.gov/PublicWeb/details/${row.lottery_id}`
        : (row.sourceUrl ?? null),
      lottery_end_date: endDate,
      open_now: 1,
      waiting_list: 0,
      source_url: row.sourceUrl ?? null,
      retrieved_on: retrievedOn,
    });
  }

  // HPD production building: tags building affordability without marking it as open to apply for.
  if (!matchedBbl) return null;
  const br4plus = sumOptionalInts(row._4_br_units, row._5_br_units, row._6_br_units);
  return emptyAffordablePathway({
    pathway_id: stableId("prd", `${matchedBbl}|${row.project_id ?? row.building_id ?? ""}`),
    bbl: matchedBbl,
    pathway_kind: "production",
    project_name: row.project_name ? String(row.project_name).trim() : null,
    address_raw: addressRaw,
    borough: row.borough ? normalizeBorough(row.borough) : null,
    zip: row.postcode ? String(row.postcode).trim() : null,
    extended_affordability: String(row.extended_affordability_status ?? "").toLowerCase() === "yes" ? 1 : 0,
    eli_units: parseIntOrNull(row.extremely_low_income_units),
    vli_units: parseIntOrNull(row.very_low_income_units),
    li_units: parseIntOrNull(row.low_income_units),
    mi_units: parseIntOrNull(row.moderate_income_units),
    mid_units: parseIntOrNull(row.middle_income_units),
    studio_units: parseIntOrNull(row.studio_units),
    br1_units: parseIntOrNull(row._1_br_units),
    br2_units: parseIntOrNull(row._2_br_units),
    br3_units: parseIntOrNull(row._3_br_units),
    br4plus_units: br4plus,
    total_affordable_units: parseIntOrNull(row.all_counted_units ?? row.counted_rental_units),
    open_now: 0,
    waiting_list: 0,
    source_url: row.sourceUrl ?? null,
    retrieved_on: retrievedOn,
  });
}

export function transformNychaRows(rows, validBbls = null, retrievedOn = DEFAULT_REFERENCE_DATE) {
  const byBbl = new Map();
  for (const row of rows) {
    validateRecordUrls(row, ["sourceUrl"]);
    const rawBbl = row.bbl ? String(row.bbl).trim() : null;
    if (!rawBbl) continue;
    if (validBbls && !validBbls.has(rawBbl)) continue;

    const existing = byBbl.get(rawBbl);
    const isPrivate =
      String(row.privately_managed ?? "")
        .trim()
        .toUpperCase() === "YES"
        ? 1
        : 0;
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
          nycha_privately_managed: isPrivate,
          source_url: row.sourceUrl ?? null,
          retrieved_on: row.retrievedOn ?? retrievedOn,
        }),
      );
    } else if (isPrivate === 1) {
      existing.nycha_privately_managed = 1;
    }
  }
  return [...byBbl.values()];
}

export function transformNychdcRerental(item, options = {}) {
  validateRecordUrls(item, ["sourceUrl", "pdfUrl", "listingUrl", "applyUrl", "ctaUrl"]);
  const validBbls = options.validBbls ?? null;
  const rawBbl = item.bbl ? String(item.bbl).trim() : null;
  const matchedBbl = rawBbl && (!validBbls || validBbls.has(rawBbl)) ? rawBbl : null;
  const notice =
    options.noticeText !== undefined
      ? parseNoticeText(options.noticeText, item.accessibility)
      : {
          open_now: item.openNow === false ? 0 : 1,
          waiting_list: item.waitingList ? 1 : 0,
          income_min: parseIntOrNull(item.incomeMin),
          income_max: parseIntOrNull(item.incomeMax),
          reserved_for: item.reservedFor ? String(item.reservedFor).trim() : null,
          apply_email: item.applyEmail ? String(item.applyEmail).trim().toLowerCase() : null,
          apply_phone: item.applyPhone ? String(item.applyPhone).trim() : null,
          notice_month: item.noticeMonth ? String(item.noticeMonth).trim() : null,
        };

  return emptyAffordablePathway({
    pathway_id: stableId("hdc", item.listingKey ?? item.platformListingId ?? item.addressRaw ?? ""),
    bbl: matchedBbl,
    pathway_kind: "nychdc-rerental",
    project_name: item.buildingName ?? item.title ?? null,
    address_raw: item.addressRaw ? String(item.addressRaw).trim() : null,
    borough: item.borough ? normalizeBorough(item.borough) : null,
    zip: item.zip ? String(item.zip).trim() : null,
    nychdc_rerental: 1,
    lottery_url: item.applyUrl ?? item.ctaUrl ?? item.pdfUrl ?? item.listingUrl ?? null,
    open_now: notice.open_now,
    waiting_list: notice.waiting_list,
    income_min: notice.income_min,
    income_max: notice.income_max,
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
  const isMitchellLama = row.list === "mitchell-lama-managers" ? 1 : 0;
  const isPql = row.list === "marketing-agent-pql" ? 1 : 0;
  const email = row.emailType === "named-person" ? null : row.email ? String(row.email).trim().toLowerCase() : null;

  return emptyAffordablePathway({
    pathway_id: stableId(isMitchellLama ? "mlm" : "pql", firmName.toLowerCase()),
    bbl: null,
    pathway_kind: isMitchellLama ? "mitchell-lama-manager" : "housing-connect-pql",
    project_name: firmName,
    address_raw: row.address ? String(row.address).trim() : null,
    is_mitchell_lama: isMitchellLama,
    is_housing_connect_pql: isPql,
    apply_email: email,
    apply_phone: row.phone ? String(row.phone).trim() : null,
    source_url: row.sourceUrl ?? null,
    retrieved_on: row.retrievedOn ?? retrievedOn,
  });
}

export function computeFreshnessRow(acrisRow, buildingRow = null, options = {}) {
  validateRecordUrls(acrisRow, ["sourceUrl", "dpsDocUrl"]);
  const referenceDate = options.referenceDate ?? DEFAULT_REFERENCE_DATE;
  const bbl = String(acrisRow.bbl ?? "").trim();
  if (!bbl) return null;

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
    dps_submetered: typeof acrisRow.dpsSubmetered === "boolean" ? (acrisRow.dpsSubmetered ? 1 : 0) : null,
    dps_doc_url: acrisRow.dpsDocUrl ? String(acrisRow.dpsDocUrl).trim() : null,
    source_url: acrisRow.sourceUrl ? String(acrisRow.sourceUrl).trim() : null,
    retrieved_on: acrisRow.retrievedOn ?? referenceDate,
  };
}

function writeChunks(outDir, prefix, table, rows) {
  if (!rows.length) return 0;
  const columns = Object.keys(rows[0]);
  let fileIndex = 0;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    fileIndex += 1;
    const slice = rows.slice(i, i + CHUNK_SIZE);
    const sql = `${slice.map((row) => buildInsertSql(table, columns, row)).join("\n")}\n`;
    writeFileSync(join(outDir, `${prefix}-${String(fileIndex).padStart(4, "0")}.sql`), sql, "utf8");
  }
  return fileIndex;
}

function parseCliArgs(argv) {
  const opts = {
    researchDir: process.env.NYC_RENTALS_RESEARCH_DIR ?? join(homedir(), "git/research/nyc-rentals"),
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

async function readIfExists(filePath) {
  if (!existsSync(filePath)) return [];
  const rows = [];
  for await (const row of readJsonl(filePath)) rows.push(row);
  return rows;
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const enrichDir = join(opts.researchDir, "data/enrichment");
  mkdirSync(opts.outDir, { recursive: true });

  const buildingIndex = new Map();
  for await (const row of readJsonl(join(opts.researchDir, "data/building-universe.jsonl"))) {
    if (Number(row.unitsRes ?? 0) >= 3) {
      buildingIndex.set(String(row.bbl), row);
    }
  }
  const validBbls = new Set(buildingIndex.keys());

  const policies = (await readIfExists(join(enrichDir, "direct-landlords.jsonl"))).map((r) =>
    transformDirectLandlord(r, opts.referenceDate),
  );
  const portals = (await readIfExists(join(enrichDir, "building-leasing-portals.jsonl"))).map((r) =>
    transformLeasingPortal(r, validBbls, opts.referenceDate),
  );

  const pathways = [];
  for (const row of await readIfExists(join(enrichDir, "affordable-buildings.jsonl"))) {
    const transformed = transformAffordableRow(row, { validBbls, referenceDate: opts.referenceDate });
    if (transformed) pathways.push(transformed);
  }
  pathways.push(
    ...transformNychaRows(await readIfExists(join(enrichDir, "nycha-bbls.jsonl")), validBbls, opts.referenceDate),
  );
  for (const item of await readIfExists(join(enrichDir, "nychdc-rerentals.jsonl"))) {
    pathways.push(transformNychdcRerental(item, { validBbls, retrievedOn: opts.referenceDate }));
  }
  for (const file of ["mitchell-lama-managers.jsonl", "housing-connect-pql.jsonl"]) {
    for (const row of await readIfExists(join(enrichDir, file))) {
      const transformed = transformAffordableManager(row, opts.referenceDate);
      if (transformed) pathways.push(transformed);
    }
  }

  const freshness = [];
  for (const row of await readIfExists(join(enrichDir, "acris-last-deed.jsonl"))) {
    const bbl = String(row.bbl ?? "").trim();
    if (!validBbls.has(bbl)) continue;
    const computed = computeFreshnessRow(row, buildingIndex.get(bbl), { referenceDate: opts.referenceDate });
    if (computed) freshness.push(computed);
  }

  writeChunks(opts.outDir, "10-portals", "building_leasing_portals", portals);
  writeChunks(opts.outDir, "11-policies", "entity_application_policies", policies);
  writeChunks(opts.outDir, "12-affordable", "affordable_pathways", pathways);
  writeChunks(opts.outDir, "13-freshness", "building_attributes_and_freshness", freshness);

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
