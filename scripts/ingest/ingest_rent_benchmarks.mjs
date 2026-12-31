#!/usr/bin/env node
/**
 * Ingests NYC public rent benchmarks into D1 SQL seed files:
 * - ACS 5-year tract median gross rent paid (`rent-acs-paid.jsonl`)
 * - StreetEasy neighborhood/borough/city median asking rents & monthly trends (`rent-streeteasy.jsonl`)
 * - HUD ZIP Small Area FMRs and Metro Area FMR (`rent-hud-fmr-fy2027.jsonl` if present, else `rent-hud-fmr.jsonl`)
 * - Borough low-season rent calendar computed from historical StreetEasy series
 *
 * Usage:
 *   node scripts/ingest/ingest_rent_benchmarks.mjs --research-dir <path> --out-dir <path> [--retrieved-on YYYY-MM-DD]
 */
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeBorough } from "./pluto_geo.mjs";
import {
  getDefaultResearchDir,
  parseOptionalInt,
  readJsonlIfExists,
  stableId,
  writeSqlChunks,
} from "./sql-helpers.mjs";

const DEFAULT_RETRIEVED_ON = "2026-12-31";
const DEFAULT_ACS_VINTAGE = 2024;
const DEFAULT_HUD_FISCAL_YEAR = 2026;
const MIN_MONTHS_PER_YEAR_FOR_SEASONALITY = 10;
const ISO_MONTH_RE = /^\d{4}-\d{2}$/;

const BEDROOM_TO_COLUMN = {
  all: "rent_all",
  studio: "rent_studio",
  1: "rent_1br",
  2: "rent_2br",
  // StreetEasy groups 3+ BR together; stored in rent_3br
  "3+": "rent_3br",
};

function parseOptionalRoundedFloat(value, decimals = 4) {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? Number(num.toFixed(decimals)) : null;
}

export function resolveHudFmrPath(enrichDir) {
  const fy2027Path = join(enrichDir, "rent-hud-fmr-fy2027.jsonl");
  if (existsSync(fy2027Path)) return fy2027Path;
  return join(enrichDir, "rent-hud-fmr.jsonl");
}

export function transformAcsRow(row, retrievedOn = DEFAULT_RETRIEVED_ON) {
  const geoid = String(row.geoid ?? "").trim();
  if (!geoid) return null;
  const vintage = parseOptionalInt(row.acsVintage) ?? DEFAULT_ACS_VINTAGE;
  return {
    benchmark_id: stableId("acs", `${vintage}|${geoid}`),
    source_kind: "acs_rent_paid",
    metric_label: `ACS ${vintage} Median Gross Rent Paid`,
    geo_level: "tract",
    geo_key: geoid,
    borough: row.county ? normalizeBorough(row.county) : null,
    fiscal_year: vintage,
    as_of_period: `${vintage}-5yr`,
    rent_all: parseOptionalInt(row.medianGrossRent),
    rent_studio: null,
    rent_1br: null,
    rent_2br: null,
    rent_3br: null,
    rent_4br: null,
    yoy_change_pct: null,
    source_url: row.sourceUrl ?? null,
    retrieved_on: row.retrievedOn ?? retrievedOn,
  };
}

export function transformHudFmrRow(row, retrievedOn = DEFAULT_RETRIEVED_ON) {
  const isZip = row.grain === "zip-safmr" || Boolean(row.zip);
  const geoKey = isZip ? String(row.zip ?? "").trim() : String(row.hudAreaCode ?? row.area ?? "").trim();
  if (!geoKey) return null;

  const fy = parseOptionalInt(row.fy) ?? DEFAULT_HUD_FISCAL_YEAR;
  const sourceKind = isZip ? "hud_safmr" : "hud_area_fmr";
  const metricLabel = isZip ? `HUD FY${fy} ZIP Small Area FMR` : `HUD FY${fy} Metro Area FMR`;

  return {
    benchmark_id: stableId("hud", `${sourceKind}|${fy}|${geoKey}`),
    source_kind: sourceKind,
    metric_label: metricLabel,
    geo_level: isZip ? "zip" : "metro",
    geo_key: geoKey,
    borough: null,
    fiscal_year: fy,
    as_of_period: `FY${fy}`,
    rent_all: null,
    rent_studio: parseOptionalInt(row.rentEfficiency),
    rent_1br: parseOptionalInt(row.rent1BR),
    rent_2br: parseOptionalInt(row.rent2BR),
    rent_3br: parseOptionalInt(row.rent3BR),
    rent_4br: parseOptionalInt(row.rent4BR),
    yoy_change_pct: null,
    source_url: row.sourceUrl ?? null,
    retrieved_on: row.retrievedOn ?? retrievedOn,
  };
}

/**
 * Converts StreetEasy monthly rows into `trends` and a single-month `latestBenchmarks` snapshot
 * per `(areaType, areaName)`. `month` is compared lexicographically as `YYYY-MM`, and rows with
 * null rent never advance `latestBenchmarks` so a trailing null month cannot wipe valid prior rents.
 */
export function transformStreetEasyRows(rows, retrievedOn = DEFAULT_RETRIEVED_ON) {
  const trends = [];
  const latestByArea = new Map();

  for (const row of rows) {
    const areaName = String(row.areaName ?? "").trim();
    const areaType = String(row.areaType ?? "neighborhood")
      .trim()
      .toLowerCase();
    const bedroomTier = String(row.bedroomCount ?? "")
      .trim()
      .toLowerCase();
    const month = String(row.month ?? "").trim();
    if (!areaName || !bedroomTier || !ISO_MONTH_RE.test(month)) continue;

    const borough = row.borough ? normalizeBorough(row.borough) : null;
    const medianRent = parseOptionalInt(row.medianAskingRent);
    const yoy = parseOptionalRoundedFloat(row.yoyChangePct, 4);
    const rowRetrievedOn = row.retrievedOn ?? retrievedOn;

    trends.push({
      trend_id: stableId("se", `${areaType}|${areaName}|${bedroomTier}|${month}`),
      area_name: areaName,
      area_type: areaType,
      borough,
      bedroom_tier: bedroomTier,
      month,
      median_asking_rent: medianRent,
      yoy_change_pct: yoy,
      source_url: row.sourceUrl ?? null,
      retrieved_on: rowRetrievedOn,
    });

    const column = BEDROOM_TO_COLUMN[bedroomTier];
    if (!column || medianRent === null) continue;

    const areaKey = `${areaType}|${areaName}`;
    let latest = latestByArea.get(areaKey);
    if (!latest || month > latest.as_of_period) {
      latest = {
        benchmark_id: stableId("sebm", areaKey),
        source_kind: "streeteasy_asking",
        metric_label: "StreetEasy Median Asking Rent",
        geo_level: areaType,
        geo_key: areaName,
        borough,
        fiscal_year: null,
        as_of_period: month,
        rent_all: null,
        rent_studio: null,
        rent_1br: null,
        rent_2br: null,
        rent_3br: null,
        rent_4br: null,
        yoy_change_pct: null,
        source_url: row.sourceUrl ?? null,
        retrieved_on: rowRetrievedOn,
      };
      latestByArea.set(areaKey, latest);
    }

    if (month === latest.as_of_period) {
      latest[column] = medianRent;
      if (bedroomTier === "all" && yoy !== null) {
        latest.yoy_change_pct = yoy;
      }
    }
  }

  return { trends, latestBenchmarks: [...latestByArea.values()] };
}

function findLongestCircularRun(monthsSet) {
  let bestStart = 1;
  let bestLen = 0;
  for (let start = 1; start <= 12; start += 1) {
    if (!monthsSet.has(start)) continue;
    let len = 0;
    while (len < 12 && monthsSet.has(((start - 1 + len) % 12) + 1)) {
      len += 1;
    }
    if (len > bestLen) {
      bestLen = len;
      bestStart = start;
    }
  }
  const run = [];
  for (let i = 0; i < bestLen; i += 1) {
    run.push(((bestStart - 1 + i) % 12) + 1);
  }
  return run;
}

/**
 * Computes each borough's low-season rent window (months whose asking rent is
 * typically below that year's average) from StreetEasy monthly borough series.
 */
export function computeBoroughLowSeason(rows, computedOn = DEFAULT_RETRIEVED_ON) {
  const byBoroughYear = new Map();

  for (const row of rows) {
    if (String(row.areaType ?? "").toLowerCase() !== "borough") continue;
    if (String(row.bedroomCount ?? "").toLowerCase() !== "all") continue;
    const rent = parseOptionalInt(row.medianAskingRent);
    if (rent === null || rent <= 0) continue;

    const match = String(row.month ?? "").match(/^(\d{4})-(\d{2})$/);
    if (!match) continue;
    const year = Number(match[1]);
    const monthNum = Number(match[2]);
    const borough = normalizeBorough(row.borough ?? row.areaName);

    let yearMap = byBoroughYear.get(borough);
    if (!yearMap) {
      yearMap = new Map();
      byBoroughYear.set(borough, yearMap);
    }
    let entries = yearMap.get(year);
    if (!entries) {
      entries = [];
      yearMap.set(year, entries);
    }
    entries.push({ monthNum, rent });
  }

  const results = [];
  for (const [borough, yearMap] of byBoroughYear.entries()) {
    const ratiosByMonth = new Map();
    let sampleYears = 0;

    for (const entries of yearMap.values()) {
      if (entries.length < MIN_MONTHS_PER_YEAR_FOR_SEASONALITY) continue;
      sampleYears += 1;
      const yearMean = entries.reduce((sum, e) => sum + e.rent, 0) / entries.length;
      for (const entry of entries) {
        const list = ratiosByMonth.get(entry.monthNum) ?? [];
        list.push(entry.rent / yearMean);
        ratiosByMonth.set(entry.monthNum, list);
      }
    }

    if (sampleYears === 0) continue;
    const lowMonths = new Set();
    for (const [monthNum, ratios] of ratiosByMonth.entries()) {
      const avgRatio = ratios.reduce((sum, r) => sum + r, 0) / ratios.length;
      if (avgRatio < 1) lowMonths.add(monthNum);
    }
    if (lowMonths.size === 0) continue;

    const run = findLongestCircularRun(lowMonths);
    results.push({
      borough,
      bedroom_tier: "all",
      low_season_start_month: run[0],
      low_season_end_month: run[run.length - 1],
      low_season_months_json: JSON.stringify(run),
      sample_years: sampleYears,
      computed_on: computedOn,
    });
  }

  return results.sort((a, b) => a.borough.localeCompare(b.borough));
}

function parseCliArgs(argv) {
  const opts = {
    researchDir: getDefaultResearchDir(),
    outDir: ".wrangler/seed",
    retrievedOn: DEFAULT_RETRIEVED_ON,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--research-dir" && argv[i + 1]) {
      i += 1;
      opts.researchDir = argv[i];
    } else if (argv[i] === "--out-dir" && argv[i + 1]) {
      i += 1;
      opts.outDir = argv[i];
    } else if (argv[i] === "--retrieved-on" && argv[i + 1]) {
      i += 1;
      opts.retrievedOn = argv[i];
    }
  }
  return opts;
}

async function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const enrichDir = join(opts.researchDir, "data/enrichment");
  mkdirSync(opts.outDir, { recursive: true });

  const acsRaw = await readJsonlIfExists(join(enrichDir, "rent-acs-paid.jsonl"));
  const acsRows = acsRaw.map((r) => transformAcsRow(r, opts.retrievedOn)).filter(Boolean);

  const hudPath = resolveHudFmrPath(enrichDir);
  const hudRaw = await readJsonlIfExists(hudPath);
  const hudRows = hudRaw.map((r) => transformHudFmrRow(r, opts.retrievedOn)).filter(Boolean);

  const seRaw = await readJsonlIfExists(join(enrichDir, "rent-streeteasy.jsonl"));
  const { trends, latestBenchmarks } = transformStreetEasyRows(seRaw, opts.retrievedOn);
  const seasonality = computeBoroughLowSeason(seRaw, opts.retrievedOn);

  const benchmarks = [...acsRows, ...hudRows, ...latestBenchmarks];
  const sources = [
    {
      source_id: "acs-rent-paid",
      name: "US Census ACS 5-Year Median Gross Rent Paid (B25064)",
      source_url: acsRows[0]?.source_url ?? null,
      record_count: acsRows.length,
      retrieved_on: acsRows[0]?.retrieved_on ?? opts.retrievedOn,
    },
    {
      source_id: "hud-safmr",
      name: "HUD Small Area Fair Market Rents (ZIP SAFMR)",
      source_url: hudRows[0]?.source_url ?? null,
      record_count: hudRows.length,
      retrieved_on: hudRows[0]?.retrieved_on ?? opts.retrievedOn,
    },
    {
      source_id: "streeteasy-trends",
      name: "StreetEasy Median Asking Rent Monthly Series",
      source_url: trends[0]?.source_url ?? null,
      record_count: trends.length,
      retrieved_on: trends[0]?.retrieved_on ?? opts.retrievedOn,
    },
  ];

  writeSqlChunks(opts.outDir, "30-rent-benchmarks", "rent_benchmarks", benchmarks);
  writeSqlChunks(opts.outDir, "31-rent-trends", "neighborhood_rent_trends", trends);
  writeSqlChunks(opts.outDir, "32-rent-seasonality", "borough_rent_seasonality", seasonality);
  writeSqlChunks(opts.outDir, "33-rent-sources", "data_sources", sources);

  console.log(
    `Rent benchmarks ready in ${opts.outDir}: ${benchmarks.length} benchmarks, ${trends.length} monthly trends, ${seasonality.length} borough seasonality rows`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
