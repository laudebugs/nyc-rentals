#!/usr/bin/env node
/**
 * Writes SQL that gives each building its 2020 census tract, from NYC PLUTO (64uk-42ks).
 * Rent paid (ACS) exists only per tract, so this is what ties a building to it.
 *
 * Usage:
 *   node scripts/ingest/ingest_census_tracts.mjs --out-dir <path>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { MIN_RESIDENTIAL_UNITS } from "./pluto_geo.mjs";
import { fetchSocrataBatches } from "./socrata.mjs";
import { sqlValue } from "./sql-helpers.mjs";

const PLUTO_ENDPOINT = "https://data.cityofnewyork.us/resource/64uk-42ks.json";
/** D1 refuses a statement over 100 KB. This many 10-digit lot numbers stay far below that. */
const MAX_BBLS_PER_STATEMENT = 1000;

/** State and county codes of the census, by the borough digit that starts a city tract code. */
const COUNTY_GEOID_BY_BOROUGH_DIGIT = {
  1: "36061",
  2: "36005",
  3: "36047",
  4: "36081",
  5: "36085",
};

/** Turns the city's tract code, such as "3026400", into the census one that ACS uses, "36047026400". */
export function toTractGeoid(cityTractCode) {
  const match = String(cityTractCode ?? "").match(/^([1-5])(\d{6})$/);
  if (!match) return null;
  const [, boroughDigit, tract] = match;
  return `${COUNTY_GEOID_BY_BOROUGH_DIGIT[boroughDigit]}${tract}`;
}

/** Builds one UPDATE per tract, or a few for a tract with many buildings. Lots without a tract stay as they are. */
export function buildTractUpdates(plutoRows) {
  const bblsByTract = new Map();
  for (const { bbl: rawBbl, bct2020 } of plutoRows) {
    const tract = toTractGeoid(bct2020);
    // PLUTO publishes lot numbers as decimals, such as "3061820072.00000000".
    const bbl = String(rawBbl ?? "").split(".")[0];
    if (!tract || !/^\d{10}$/.test(bbl)) continue;
    const bbls = bblsByTract.get(tract) ?? [];
    bbls.push(bbl);
    bblsByTract.set(tract, bbls);
  }

  const statements = [];
  for (const [tract, bbls] of bblsByTract) {
    for (let i = 0; i < bbls.length; i += MAX_BBLS_PER_STATEMENT) {
      const bblList = bbls
        .slice(i, i + MAX_BBLS_PER_STATEMENT)
        .map(sqlValue)
        .join(", ");
      statements.push(`UPDATE buildings SET census_tract = ${sqlValue(tract)} WHERE bbl IN (${bblList});`);
    }
  }
  return statements;
}

async function runCli() {
  const { values } = parseArgs({ options: { "out-dir": { type: "string", default: ".wrangler/seed" } } });
  const outDir = values["out-dir"];
  mkdirSync(outDir, { recursive: true });

  const plutoRows = await fetchSocrataBatches(PLUTO_ENDPOINT, {
    $select: "bbl,bct2020",
    $where: `unitsres >= ${MIN_RESIDENTIAL_UNITS}`,
  });
  const statements = buildTractUpdates(plutoRows);
  // The loader runs files by name, and "01-buildings" replaces whole rows, so this one has to come later.
  writeFileSync(join(outDir, "06-census-tracts-0001.sql"), `${statements.join("\n")}\n`, "utf8");
  console.log(`Census tracts ready in ${outDir}: ${plutoRows.length} lots, ${statements.length} updates`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
