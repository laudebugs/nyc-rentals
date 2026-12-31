import type { Suggestion, SuggestResponse } from "../../shared/types";
import { appendAddressSearch, readAddressWords } from "./address-search";
import { findCityAddresses } from "./city-addresses";
import { jsonResponse, parseJsonStringArray } from "./http";
import { slugifyManagerName } from "./query-helpers";

const FEWEST_LETTERS = 2;
const LONGEST_TEXT = 100;
/** The most of each kind, so that one kind never pushes the others out of the list. */
const MOST_PER_KIND = { manager: 3, borough: 1, zip: 3, station: 3, project: 3, building: 5, address: 4 };
/** With this many of our own buildings there is no need to ask the city. */
const ENOUGH_BUILDINGS = 3;
const BOROUGHS = ["Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];

/**
 * Keeps the rows where every typed word begins a word of `columnSql`: a space goes before both, then one is sought.
 * A hyphen parts words too, because the city writes "14 St-Union Sq".
 */
function matchWords(columnSql: string, words: readonly string[]) {
  return {
    sql: words.map(() => `instr(' ' || REPLACE(LOWER(${columnSql}), '-', ' '), ?) > 0`).join(" AND "),
    binds: words.map((word) => ` ${word}`),
  };
}

async function findBuildings(db: D1Database, text: string): Promise<Suggestion[]> {
  const clauses: string[] = [];
  const binds: unknown[] = [];
  appendAddressSearch(text, { addressSql: "address", zipSql: "zipcode" }, clauses, binds);
  if (clauses.length === 0) return [];
  const rows = await db
    .prepare(
      `SELECT bbl, address, borough, zipcode, latitude, longitude, units_res, active_listing_count
       FROM buildings WHERE ${clauses.join(" AND ")} AND latitude IS NOT NULL
       ORDER BY active_listing_count > 0 DESC, address GLOB '[0-9]*' DESC, LENGTH(address), units_res DESC LIMIT ${MOST_PER_KIND.building}`,
    )
    .bind(...binds)
    .all<Record<string, string | number>>();
  return rows.results.map((row) => ({
    kind: "building",
    bbl: String(row.bbl),
    address: String(row.address),
    borough: String(row.borough),
    zipcode: row.zipcode ? String(row.zipcode) : null,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    homes: Number(row.units_res),
    homesToRent: Number(row.active_listing_count),
  }));
}

/** Buildings that people know by the name of a city program's project. Many such names only repeat the address. */
async function findProjects(db: D1Database, words: readonly string[]): Promise<Suggestion[]> {
  const match = matchWords("ap.project_name", words);
  const rows = await db
    .prepare(
      `SELECT MIN(ap.project_name) AS name, b.bbl, b.address, b.borough, b.latitude, b.longitude
       FROM affordable_pathways ap JOIN buildings b ON b.bbl = ap.bbl
       WHERE ${match.sql}
         AND ap.project_name NOT GLOB '[0-9]*' AND b.latitude IS NOT NULL
       GROUP BY b.bbl ORDER BY MAX(ap.open_now) DESC, LENGTH(name) LIMIT ${MOST_PER_KIND.project}`,
    )
    .bind(...match.binds)
    .all<Record<string, string | number>>();
  return rows.results.map((row) => ({
    kind: "project",
    name: String(row.name),
    bbl: String(row.bbl),
    address: String(row.address),
    borough: String(row.borough),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));
}

async function findStations(db: D1Database, words: readonly string[]): Promise<Suggestion[]> {
  const match = matchWords("name", words);
  const rows = await db
    .prepare(
      `SELECT stop_id, name, lines_json, latitude, longitude FROM transit_stops
       WHERE mode = 'subway' AND ${match.sql}
       ORDER BY LENGTH(name), LENGTH(lines_json) DESC LIMIT ${MOST_PER_KIND.station}`,
    )
    .bind(...match.binds)
    .all<Record<string, string | number>>();
  return rows.results.map((row) => ({
    kind: "station",
    stopId: String(row.stop_id),
    name: String(row.name),
    lines: parseJsonStringArray(String(row.lines_json)),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));
}

async function findManagers(db: D1Database, words: readonly string[]): Promise<Suggestion[]> {
  const nameSql = "entity_name || ' ' || COALESCE(REPLACE(REPLACE(aliases_json, '\"', ' '), '[', ' '), '')";
  const match = matchWords(nameSql, words);
  const rows = await db
    .prepare(
      `SELECT entity_name FROM entity_application_policies
       WHERE direct_leasing = 1 AND ${match.sql} ORDER BY entity_name LIMIT ${MOST_PER_KIND.manager}`,
    )
    .bind(...match.binds)
    .all<{ entity_name: string }>();
  return rows.results.map(({ entity_name: name }) => ({ kind: "manager", name, slug: slugifyManagerName(name) }));
}

async function findZips(db: D1Database, text: string): Promise<Suggestion[]> {
  if (!/^\d{2,5}$/.test(text)) return [];
  const rows = await db
    .prepare(
      `SELECT zipcode, borough, COUNT(*) AS buildings FROM buildings
       WHERE zipcode >= ? AND zipcode < ? GROUP BY zipcode ORDER BY buildings DESC LIMIT ${MOST_PER_KIND.zip}`,
    )
    .bind(text, `${text}~`)
    .all<{ zipcode: string; borough: string; buildings: number }>();
  return rows.results.map((row) => ({ kind: "zip", ...row, zipcode: String(row.zipcode) }));
}

const findBoroughs = (text: string): Suggestion[] =>
  BOROUGHS.filter((borough) => borough.toLowerCase().startsWith(text.toLowerCase().replace(/^the /, "")))
    .slice(0, MOST_PER_KIND.borough)
    .map((borough) => ({ kind: "borough", borough }));

/** Addresses without an apartment building of ours, such as an office or a school. Null when the city did not answer. */
async function findOtherAddresses(text: string, ownBuildings: readonly Suggestion[]): Promise<Suggestion[] | null> {
  const looksLikeAddress = /\d/.test(text) && /[a-z]/i.test(text);
  if (!looksLikeAddress || ownBuildings.length >= ENOUGH_BUILDINGS) return [];
  const cityAddresses = await findCityAddresses(text, 2 * MOST_PER_KIND.address);
  if (!cityAddresses) return null;
  const ownBbls = new Set(ownBuildings.map((own) => (own.kind === "building" ? own.bbl : null)));
  const found = new Map<string, Suggestion>();
  for (const { bbl, ...place } of cityAddresses) {
    // Several entrances of one building come back as several places.
    const key = `${place.address} ${place.borough}`.toLowerCase();
    if (!found.has(key) && !(bbl && ownBbls.has(bbl))) found.set(key, { kind: "address", ...place });
  }
  return [...found.values()].slice(0, MOST_PER_KIND.address);
}

/** What the typed words may mean, from our own data first: `/api/suggest?text=`. */
export async function handleSuggest(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const text = (new URL(request.url).searchParams.get("text") ?? "").trim().slice(0, LONGEST_TEXT);
  const words = readAddressWords(text)
    .flatMap((word) => word.text.split("-"))
    .filter(Boolean);
  if (text.length < FEWEST_LETTERS || words.length === 0) {
    return jsonResponse({ suggestions: [] } satisfies SuggestResponse, { omitBody });
  }
  const buildingsAndAddresses = findBuildings(db, text).then(async (buildings) => ({
    buildings,
    addresses: await findOtherAddresses(text, buildings),
  }));
  const [{ buildings, addresses }, ...others] = await Promise.all([
    buildingsAndAddresses,
    findBoroughs(text),
    findZips(db, text),
    findManagers(db, words),
    findStations(db, words),
    findProjects(db, words),
  ]);
  const suggestions = [...others.flat(), ...buildings, ...(addresses ?? [])];
  return jsonResponse({ suggestions } satisfies SuggestResponse, {
    omitBody,
    // An answer without the city's part must not outlast the city's trouble.
    cacheControl: addresses ? "public, max-age=3600" : "no-store",
  });
}
