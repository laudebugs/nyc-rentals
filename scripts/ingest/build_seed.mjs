#!/usr/bin/env node
/**
 * Builds chunked SQL seed files for local D1 loading from ~/git/research/nyc-rentals.
 * Usage: node scripts/ingest/build_seed.mjs --research-dir <path> --out-dir <path> [--limit <n>]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { applyListingStatsToBuildings, cleanListingRow } from "./clean_listings.mjs";
import { buildEntitiesAndAssignTiers } from "./entities_portfolios.mjs";
import { buildBuildingRow } from "./pluto_geo.mjs";
import { buildInsertSql, readJsonl } from "./sql-helpers.mjs";

const CHUNK_SIZE = 2000;

function parseArgs(argv) {
  const opts = {
    researchDir: process.env.NYC_RENTALS_RESEARCH_DIR ?? join(homedir(), "git/research/nyc-rentals"),
    outDir: ".wrangler/seed",
    limit: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--research-dir" && argv[i + 1]) {
      i += 1;
      opts.researchDir = argv[i];
    } else if (argv[i] === "--out-dir" && argv[i + 1]) {
      i += 1;
      opts.outDir = argv[i];
    } else if (argv[i] === "--limit" && argv[i + 1]) {
      i += 1;
      opts.limit = Number(argv[i]);
    }
  }
  return opts;
}

function writeChunks(outDir, prefix, table, columns, rows) {
  let fileIndex = 0;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    fileIndex += 1;
    const slice = rows.slice(i, i + CHUNK_SIZE);
    const sql = `${slice.map((r) => buildInsertSql(table, columns, r)).join("\n")}\n`;
    const fileName = `${prefix}-${String(fileIndex).padStart(4, "0")}.sql`;
    writeFileSync(join(outDir, fileName), sql, "utf8");
  }
  return fileIndex;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  mkdirSync(opts.outDir, { recursive: true });

  const geoByBbl = new Map();
  for await (const row of readJsonl(join(opts.researchDir, "data/enrichment/pluto-geo.jsonl"))) {
    geoByBbl.set(String(row.bbl), row);
  }

  const buildingRows = [];
  const contactsByBbl = new Map();
  for await (const row of readJsonl(join(opts.researchDir, "data/building-universe.jsonl"))) {
    const bldg = buildBuildingRow(row, geoByBbl.get(String(row.bbl)));
    if (!bldg) continue;
    buildingRows.push(bldg);
    if (row.contacts?.length) contactsByBbl.set(bldg.bbl, row.contacts);
    if (opts.limit && buildingRows.length >= opts.limit) break;
  }

  const agentRecords = [];
  for await (const row of readJsonl(join(opts.researchDir, "data/managing-agents.jsonl"))) {
    agentRecords.push(row);
  }

  const platformRecords = [];
  for await (const row of readJsonl(join(opts.researchDir, "data/platforms.jsonl"))) {
    platformRecords.push(row);
  }

  const { entities, links } = buildEntitiesAndAssignTiers(buildingRows, contactsByBbl, agentRecords, platformRecords);

  const validBbls = new Set(buildingRows.map((b) => b.bbl));
  const cleanedListings = [];
  for await (const row of readJsonl(join(opts.researchDir, "data/listings/current.jsonl"))) {
    cleanedListings.push(cleanListingRow(row, validBbls));
  }
  applyListingStatsToBuildings(buildingRows, cleanedListings);

  const sources = [
    {
      source_id: "pluto-geo",
      name: "NYC PLUTO Geocoded Multi-Family",
      source_url: "https://data.cityofnewyork.us/resource/64uk-42ks",
      record_count: buildingRows.length,
      retrieved_on: "2026-12-31",
    },
    {
      source_id: "managing-agents",
      name: "HPD Managing Agents (Phase 2b)",
      source_url: "https://data.cityofnewyork.us/resource/feu5-w2e2",
      record_count: entities.length,
      retrieved_on: "2026-12-31",
    },
    {
      source_id: "listings-current",
      name: "NYC Rentals Listings Snapshot",
      source_url: null,
      record_count: cleanedListings.length,
      retrieved_on: "2026-12-30",
    },
  ];

  const bldgCols = Object.keys(buildingRows[0] ?? {});
  const entCols = Object.keys(entities[0] ?? {});
  const linkCols = ["bbl", "entity_id", "role"];
  const listCols = Object.keys(cleanedListings[0] ?? {});
  const srcCols = ["source_id", "name", "source_url", "record_count", "retrieved_on"];

  if (buildingRows.length) writeChunks(opts.outDir, "01-buildings", "buildings", bldgCols, buildingRows);
  if (entities.length) writeChunks(opts.outDir, "02-entities", "entities", entCols, entities);
  if (links.length) writeChunks(opts.outDir, "03-links", "building_entities", linkCols, links);
  if (cleanedListings.length) writeChunks(opts.outDir, "04-listings", "listings", listCols, cleanedListings);
  writeChunks(opts.outDir, "05-sources", "data_sources", srcCols, sources);

  console.log(
    `Seed ready in ${opts.outDir}: ${buildingRows.length} buildings, ${entities.length} entities, ${links.length} links, ${cleanedListings.length} listings`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
