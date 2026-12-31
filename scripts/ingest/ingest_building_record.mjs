#!/usr/bin/env node
/**
 * Loads NYC Open Data HPD open violations (wvxf-dwi5), HPD heat/hot-water complaints (ygpa-z7cr),
 * and HPD bedbug reports (wz6d-d3jb) into D1 SQL seed files for `building_record` and
 * `entity_violation_rates`.
 *
 * Usage:
 *   node scripts/ingest/ingest_building_record.mjs --research-dir <path> --out-dir <path> [--fetch] [--checked-at YYYY-MM-DD]
 */
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildEntitiesAndAssignTiers } from "./entities_portfolios.mjs";
import { buildBuildingRow, MIN_RESIDENTIAL_UNITS } from "./pluto_geo.mjs";
import {
  getDefaultResearchDir,
  parseOptionalInt,
  readJsonl,
  readJsonlIfExists,
  writeSqlChunks,
} from "./sql-helpers.mjs";

const DEFAULT_CHECKED_AT = "2026-12-31";
const SOCRATA_PAGE_SIZE = 50_000;
const HEAT_WINDOW_MONTHS = 12;

const SOCRATA_ENDPOINTS = {
  violations: "https://data.cityofnewyork.us/resource/wvxf-dwi5.json",
  complaints: "https://data.cityofnewyork.us/resource/ygpa-z7cr.json",
  bedbugs: "https://data.cityofnewyork.us/resource/wz6d-d3jb.json",
};

const BORO_TO_CODE = {
  1: "1",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  MN: "1",
  MANHATTAN: "1",
  BX: "2",
  BRONX: "2",
  "THE BRONX": "2",
  BK: "3",
  BROOKLYN: "3",
  QN: "4",
  QUEENS: "4",
  SI: "5",
  "STATEN ISLAND": "5",
};

const HEAT_CATEGORY_RE = /\b(heat\/hot\s*water|heating|hot\s*water)\b/i;

export function composeBblFromParts(boroRaw, blockRaw, lotRaw) {
  const boroKey = String(boroRaw ?? "")
    .trim()
    .toUpperCase();
  const boroCode = BORO_TO_CODE[boroKey];
  const blockNum = parseOptionalInt(blockRaw);
  const lotNum = parseOptionalInt(lotRaw);
  if (!boroCode || blockNum === null || lotNum === null || blockNum < 0 || lotNum < 0) {
    return null;
  }
  return `${boroCode}${String(blockNum).padStart(5, "0")}${String(lotNum).padStart(4, "0")}`;
}

export function isHeatOrHotWaterComplaint(row) {
  const major = String(row?.major_category ?? row?.majorcategory ?? "");
  const minor = String(row?.minor_category ?? row?.minorcategory ?? "");
  const status = String(row?.complaint_type ?? "");
  return HEAT_CATEGORY_RE.test(major) || HEAT_CATEGORY_RE.test(minor) || HEAT_CATEGORY_RE.test(status);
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
  const totalMonths = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, daysInTargetMonth))).toISOString().slice(0, 10);
}

function parseFilingYear(row) {
  const dateStr =
    parseIsoDate(row.filing_period_end_date) ??
    parseIsoDate(row.filing_date) ??
    parseIsoDate(row.filing_period_start_date);
  if (dateStr) return Number(dateStr.slice(0, 4));
  const explicitYear = parseOptionalInt(row.filing_year ?? row.filingYear);
  return explicitYear && explicitYear >= 2000 && explicitYear <= 2100 ? explicitYear : null;
}

function isBuildingRegistered(building) {
  if (typeof building.hpd_registered === "number") return building.hpd_registered === 1;
  if (typeof building.hpd_registered === "boolean") return building.hpd_registered;
  return Boolean(
    building.hpd_registration_id ||
      building.hpd_building_id ||
      building.hpdRegistration?.registrationId ||
      building.hpdRegistration?.buildingId,
  );
}

function resolveBblForRecord(row, bblByHpdBuildingId, knownBbls) {
  const hpdId = String(row.buildingid ?? row.building_id ?? "").trim();
  if (hpdId && bblByHpdBuildingId.has(hpdId)) {
    return bblByHpdBuildingId.get(hpdId);
  }
  const directBbl = String(row.bbl ?? "").trim();
  if (directBbl && knownBbls.has(directBbl)) {
    return directBbl;
  }
  const composed = composeBblFromParts(row.boroid ?? row.borough_id ?? row.borough, row.block, row.lot);
  if (composed && knownBbls.has(composed)) {
    return composed;
  }
  return null;
}

function buildLookupIndexes(buildings) {
  const bblByHpdBuildingId = new Map();
  const knownBbls = new Set();
  const registeredByBbl = new Map();

  for (const building of buildings) {
    const bbl = String(building.bbl).trim();
    if (!bbl) continue;
    knownBbls.add(bbl);
    const registered = isBuildingRegistered(building);
    registeredByBbl.set(bbl, registered);
    const hpdId = String(building.hpd_building_id ?? building.hpdRegistration?.buildingId ?? "").trim();
    if (hpdId) bblByHpdBuildingId.set(hpdId, bbl);
  }

  return { bblByHpdBuildingId, knownBbls, registeredByBbl };
}

function accumulateViolations(violations, bblByHpdBuildingId, knownBbls, registeredByBbl) {
  const byBbl = new Map();
  const seenPerBbl = new Map();

  for (const row of violations) {
    const status = String(row.violationstatus ?? row.status ?? "Open")
      .trim()
      .toLowerCase();
    if (status && status !== "open") continue;

    const bbl = resolveBblForRecord(row, bblByHpdBuildingId, knownBbls);
    if (!bbl || !registeredByBbl.get(bbl)) continue;

    const violationId = String(
      row.violationid ??
        row.violation_id ??
        `${row.novid ?? ""}|${row.class ?? ""}|${row.inspectiondate ?? ""}|${row.novdescription ?? ""}`,
    ).trim();

    let seen = seenPerBbl.get(bbl);
    if (!seen) {
      seen = new Set();
      seenPerBbl.set(bbl, seen);
    }
    if (violationId && seen.has(violationId)) continue;
    if (violationId) seen.add(violationId);

    const counts = byBbl.get(bbl) ?? { total: 0, a: 0, b: 0, c: 0 };
    counts.total += 1;
    const cls = String(row.class ?? "")
      .trim()
      .toUpperCase();
    if (cls === "A") counts.a += 1;
    else if (cls === "B") counts.b += 1;
    else if (cls === "C") counts.c += 1;
    byBbl.set(bbl, counts);
  }

  return byBbl;
}

function accumulateHeatComplaints(complaints, bblByHpdBuildingId, knownBbls, registeredByBbl, referenceDate) {
  const cutoffDate = subtractMonthsIso(referenceDate, HEAT_WINDOW_MONTHS);
  const countsByBbl = new Map();
  const seenPerBbl = new Map();

  for (const row of complaints) {
    if (!isHeatOrHotWaterComplaint(row)) continue;
    const receivedDate = parseIsoDate(row.received_date ?? row.receiveddate);
    if (receivedDate && receivedDate < cutoffDate) continue;

    const bbl = resolveBblForRecord(row, bblByHpdBuildingId, knownBbls);
    if (!bbl || !registeredByBbl.get(bbl)) continue;

    const complaintId = String(row.complaint_id ?? row.complaintid ?? "").trim();
    if (complaintId) {
      let seen = seenPerBbl.get(bbl);
      if (!seen) {
        seen = new Set();
        seenPerBbl.set(bbl, seen);
      }
      if (seen.has(complaintId)) continue;
      seen.add(complaintId);
    }

    countsByBbl.set(bbl, (countsByBbl.get(bbl) ?? 0) + 1);
  }

  return countsByBbl;
}

function accumulateBedbugReports(bedbugs, bblByHpdBuildingId, knownBbls, registeredByBbl) {
  const latestByBbl = new Map();

  for (const row of bedbugs) {
    const bbl = resolveBblForRecord(row, bblByHpdBuildingId, knownBbls);
    if (!bbl || !registeredByBbl.get(bbl)) continue;

    const filingYear = parseFilingYear(row);
    const infestedUnits = parseOptionalInt(row.infested_dwelling_unit_count ?? row.infestedUnits);
    const filingDate = parseIsoDate(row.filing_date ?? row.filing_period_end_date) ?? "";
    const existing = latestByBbl.get(bbl);

    const isNewer =
      !existing ||
      (filingYear ?? 0) > (existing.filingYear ?? 0) ||
      ((filingYear ?? 0) === (existing.filingYear ?? 0) && filingDate > existing.filingDate);

    if (isNewer) {
      latestByBbl.set(bbl, { infestedUnits, filingYear, filingDate });
    }
  }

  return latestByBbl;
}

/**
 * Aggregates open violations, trailing 12-month heat complaints, and latest bedbug filings
 * per BBL. Registered buildings with no violations/complaints store 0 with checked_at dates;
 * buildings outside the HPD register store NULL counts so UI never mislabels them as "none".
 */
export function aggregateBuildingRecords(buildings, options = {}) {
  const checkedAt = options.checkedAt ?? DEFAULT_CHECKED_AT;
  const referenceDate = options.referenceDate ?? checkedAt;
  const { bblByHpdBuildingId, knownBbls, registeredByBbl } = buildLookupIndexes(buildings);

  const violationsByBbl = accumulateViolations(
    options.violations ?? [],
    bblByHpdBuildingId,
    knownBbls,
    registeredByBbl,
  );
  const heatByBbl = accumulateHeatComplaints(
    options.complaints ?? [],
    bblByHpdBuildingId,
    knownBbls,
    registeredByBbl,
    referenceDate,
  );
  const bedbugByBbl = accumulateBedbugReports(options.bedbugs ?? [], bblByHpdBuildingId, knownBbls, registeredByBbl);

  const records = [];
  for (const bbl of knownBbls) {
    const registered = registeredByBbl.get(bbl);
    if (!registered) {
      records.push({
        bbl,
        hpd_registered: 0,
        open_violations_total: null,
        open_violations_a: null,
        open_violations_b: null,
        open_violations_c: null,
        heat_complaints_12m: null,
        bedbug_infested_units: null,
        bedbug_filing_year: null,
        violations_checked_at: checkedAt,
        complaints_checked_at: checkedAt,
        bedbug_checked_at: checkedAt,
      });
      continue;
    }

    const viol = violationsByBbl.get(bbl) ?? { total: 0, a: 0, b: 0, c: 0 };
    const heatCount = heatByBbl.get(bbl) ?? 0;
    const bedbug = bedbugByBbl.get(bbl) ?? null;

    records.push({
      bbl,
      hpd_registered: 1,
      open_violations_total: viol.total,
      open_violations_a: viol.a,
      open_violations_b: viol.b,
      open_violations_c: viol.c,
      heat_complaints_12m: heatCount,
      bedbug_infested_units: bedbug ? bedbug.infestedUnits : null,
      bedbug_filing_year: bedbug ? bedbug.filingYear : null,
      violations_checked_at: checkedAt,
      complaints_checked_at: checkedAt,
      bedbug_checked_at: checkedAt,
    });
  }

  return records;
}

/**
 * Computes open violations per 100 residential units for each managing agent,
 * counting HPD-registered buildings only.
 */
export function computeManagerViolationRates(links, buildingsByBbl, recordsByBbl, computedAt = DEFAULT_CHECKED_AT) {
  const byEntity = new Map();

  for (const link of links) {
    const role = String(link.role ?? "").toLowerCase();
    if (role !== "agent" && role !== "managingagent") continue;

    const bbl = String(link.bbl);
    const record = recordsByBbl.get(bbl);
    const building = buildingsByBbl.get(bbl);
    if (!record || record.hpd_registered !== 1 || record.open_violations_total === null || !building) {
      continue;
    }

    const units = parseOptionalInt(building.units_res ?? building.unitsRes) ?? 0;
    let agg = byEntity.get(link.entity_id);
    if (!agg) {
      agg = {
        entity_id: link.entity_id,
        seenBbls: new Set(),
        registered_buildings_count: 0,
        registered_units_count: 0,
        open_violations_total: 0,
        open_violations_c: 0,
      };
      byEntity.set(link.entity_id, agg);
    }
    if (agg.seenBbls.has(bbl)) continue;
    agg.seenBbls.add(bbl);

    agg.registered_buildings_count += 1;
    agg.registered_units_count += units;
    agg.open_violations_total += record.open_violations_total;
    agg.open_violations_c += record.open_violations_c ?? 0;
  }

  return [...byEntity.values()].map((agg) => ({
    entity_id: agg.entity_id,
    registered_buildings_count: agg.registered_buildings_count,
    registered_units_count: agg.registered_units_count,
    open_violations_total: agg.open_violations_total,
    open_violations_c: agg.open_violations_c,
    open_violations_per_100_units:
      agg.registered_units_count > 0
        ? Number(((agg.open_violations_total / agg.registered_units_count) * 100).toFixed(2))
        : null,
    computed_at: computedAt,
  }));
}

export async function fetchSocrataBatches(endpoint, queryParams, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const pageSize = options.pageSize ?? SOCRATA_PAGE_SIZE;
  const maxPages = options.maxPages ?? 100;
  const rows = [];

  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(endpoint);
    for (const [key, val] of Object.entries(queryParams)) {
      url.searchParams.set(key, String(val));
    }
    url.searchParams.set("$limit", String(pageSize));
    url.searchParams.set("$offset", String(page * pageSize));

    const res = await fetchImpl(url.toString());
    if (!res.ok) throw new Error(`Socrata HTTP ${res.status} for ${endpoint} (offset ${page * pageSize})`);
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }

  return rows;
}

function parseCliArgs(argv) {
  const opts = {
    researchDir: getDefaultResearchDir(),
    outDir: ".wrangler/seed",
    checkedAt: DEFAULT_CHECKED_AT,
    fetchLive: false,
    limit: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--research-dir" && argv[i + 1]) {
      i += 1;
      opts.researchDir = argv[i];
    } else if (argv[i] === "--out-dir" && argv[i + 1]) {
      i += 1;
      opts.outDir = argv[i];
    } else if (argv[i] === "--checked-at" && argv[i + 1]) {
      i += 1;
      opts.checkedAt = argv[i];
    } else if (argv[i] === "--limit" && argv[i + 1]) {
      i += 1;
      opts.limit = Number(argv[i]);
    } else if (argv[i] === "--fetch") {
      opts.fetchLive = true;
    }
  }
  return opts;
}

async function loadRecordInputs(opts) {
  const enrichDir = join(opts.researchDir, "data/enrichment");
  if (!opts.fetchLive) {
    return {
      violations: await readJsonlIfExists(join(enrichDir, "hpd-violations-open.jsonl")),
      complaints: await readJsonlIfExists(join(enrichDir, "hpd-heat-complaints.jsonl")),
      bedbugs: await readJsonlIfExists(join(enrichDir, "hpd-bedbugs.jsonl")),
    };
  }
  const heatCutoff = subtractMonthsIso(opts.checkedAt, HEAT_WINDOW_MONTHS);
  const violations = await fetchSocrataBatches(SOCRATA_ENDPOINTS.violations, {
    $select: "violationid,buildingid,boroid,block,lot,bbl,class,violationstatus",
    $where: "violationstatus='Open'",
  });
  const complaints = await fetchSocrataBatches(SOCRATA_ENDPOINTS.complaints, {
    $select: "complaint_id,building_id,borough,block,lot,major_category,minor_category,received_date",
    $where: `received_date >= '${heatCutoff}' AND major_category='HEAT/HOT WATER'`,
  });
  const bedbugs = await fetchSocrataBatches(SOCRATA_ENDPOINTS.bedbugs, {
    $select: "building_id,bbl,infested_dwelling_unit_count,filing_date,filing_period_end_date",
  });
  return { violations, complaints, bedbugs };
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  mkdirSync(opts.outDir, { recursive: true });

  const buildingRows = [];
  const contactsByBbl = new Map();
  for await (const row of readJsonl(join(opts.researchDir, "data/building-universe.jsonl"))) {
    if (Number(row.unitsRes ?? 0) < MIN_RESIDENTIAL_UNITS) continue;
    const bldg = buildBuildingRow(row, null, opts.checkedAt);
    if (!bldg) continue;
    buildingRows.push(bldg);
    if (row.contacts?.length) contactsByBbl.set(bldg.bbl, row.contacts);
    if (opts.limit && buildingRows.length >= opts.limit) break;
  }

  const { violations, complaints, bedbugs } = await loadRecordInputs(opts);
  const records = aggregateBuildingRecords(buildingRows, {
    violations,
    complaints,
    bedbugs,
    checkedAt: opts.checkedAt,
    referenceDate: opts.checkedAt,
  });

  const buildingsByBbl = new Map(buildingRows.map((b) => [b.bbl, b]));
  const recordsByBbl = new Map(records.map((r) => [r.bbl, r]));
  const agentRecords = await readJsonlIfExists(join(opts.researchDir, "data/managing-agents.jsonl"));
  const platformRecords = await readJsonlIfExists(join(opts.researchDir, "data/platforms.jsonl"));
  const { links } = buildEntitiesAndAssignTiers(buildingRows, contactsByBbl, agentRecords, platformRecords);
  const managerRates = computeManagerViolationRates(links, buildingsByBbl, recordsByBbl, opts.checkedAt);

  const sources = [
    {
      source_id: "hpd-open-violations",
      name: "NYC HPD Open Housing Maintenance Code Violations",
      source_url: SOCRATA_ENDPOINTS.violations,
      record_count: violations.length,
      retrieved_on: opts.checkedAt,
    },
    {
      source_id: "hpd-heat-complaints",
      name: "NYC HPD Heat and Hot Water Complaints (12m)",
      source_url: SOCRATA_ENDPOINTS.complaints,
      record_count: complaints.length,
      retrieved_on: opts.checkedAt,
    },
    {
      source_id: "hpd-bedbug-reports",
      name: "NYC HPD Annual Bedbug Reporting",
      source_url: SOCRATA_ENDPOINTS.bedbugs,
      record_count: bedbugs.length,
      retrieved_on: opts.checkedAt,
    },
  ];

  writeSqlChunks(opts.outDir, "40-building-record", "building_record", records);
  writeSqlChunks(opts.outDir, "41-entity-violation-rates", "entity_violation_rates", managerRates);
  writeSqlChunks(opts.outDir, "42-record-sources", "data_sources", sources);

  console.log(
    `Building record ready in ${opts.outDir}: ${records.length} building records, ${managerRates.length} manager rates`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
