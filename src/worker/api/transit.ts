import type { MetaResponse, TransitResponse, TransitStopItem } from "../../shared/types";
import {
  badRequest,
  jsonResponse,
  parseBboxParam,
  parseJsonStringArray,
  parseOptionalEnumParam,
  parseOptionalIntParam,
} from "./http";
import {
  appendBboxClauses,
  BUS_CLASSES,
  mapLowSeasonRow,
  nullableNumber,
  nullableString,
  TRANSIT_MODES,
} from "./query-helpers";

const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 500;

export async function handleTransit(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const bbox = parseBboxParam(params.get("bbox"));
  if (!bbox.ok) return badRequest(bbox.error, omitBody);
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return badRequest(limit.error, omitBody);
  const mode = parseOptionalEnumParam(params, "mode", TRANSIT_MODES);
  if (!mode.ok) return badRequest(mode.error, omitBody);
  const busClass = parseOptionalEnumParam(params, "busClass", BUS_CLASSES);
  if (!busClass.ok) return badRequest(busClass.error, omitBody);
  const line = params.get("line")?.trim().toUpperCase() || null;

  const clauses: string[] = [];
  const binds: unknown[] = [];

  appendBboxClauses("", bbox.value, clauses, binds);
  if (mode.value) {
    clauses.push("mode = ?");
    binds.push(mode.value);
  }
  if (busClass.value) {
    clauses.push("service_class = ?");
    binds.push(busClass.value);
  }
  if (line) {
    clauses.push("lines_search LIKE ?");
    binds.push(`%|${line}|%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const effectiveLimit = limit.value ?? DEFAULT_LIMIT;

  const [countRow, rows] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS total FROM transit_stops ${whereSql}`)
      .bind(...binds)
      .first<{ total: number }>(),
    db
      .prepare(
        `SELECT stop_id, mode, name, agency, service_class, capacity, lines_json, color, latitude, longitude
         FROM transit_stops
         ${whereSql}
         ORDER BY mode ASC, name ASC
         LIMIT ?`,
      )
      .bind(...binds, effectiveLimit)
      .all<Record<string, unknown>>(),
  ]);

  const stops: TransitStopItem[] = (rows.results ?? []).map((row) => ({
    stopId: String(row.stop_id),
    mode: String(row.mode),
    name: String(row.name),
    agency: nullableString(row.agency),
    serviceClass: nullableString(row.service_class),
    capacity: nullableNumber(row.capacity),
    lines: parseJsonStringArray(nullableString(row.lines_json)),
    color: nullableString(row.color),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));

  const payload: TransitResponse = { total: countRow?.total ?? 0, stops };
  return jsonResponse(payload, { omitBody, cacheControl: "public, max-age=300" });
}

export async function handleMeta(db: D1Database, omitBody = false): Promise<Response> {
  const [sourceRows, boroughTrendRows, neighborhoodTrendRows, seasonRows] = await Promise.all([
    db.prepare("SELECT * FROM data_sources ORDER BY source_id ASC").all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT t.borough, t.month, t.median_asking_rent, t.yoy_change_pct
         FROM neighborhood_rent_trends t
         INNER JOIN (
           SELECT borough, MAX(month) AS latest_month
           FROM neighborhood_rent_trends
           WHERE area_type = 'borough' AND bedroom_tier = 'all' AND median_asking_rent IS NOT NULL
           GROUP BY borough
         ) latest ON latest.borough = t.borough AND latest.latest_month = t.month
         WHERE t.area_type = 'borough' AND t.bedroom_tier = 'all'
         ORDER BY t.borough ASC`,
      )
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT t.area_name, t.borough, t.month, t.median_asking_rent, t.yoy_change_pct
         FROM neighborhood_rent_trends t
         INNER JOIN (
           SELECT area_name, MAX(month) AS latest_month
           FROM neighborhood_rent_trends
           WHERE area_type = 'neighborhood' AND bedroom_tier = 'all' AND median_asking_rent IS NOT NULL
           GROUP BY area_name
         ) latest ON latest.area_name = t.area_name AND latest.latest_month = t.month
         WHERE t.area_type = 'neighborhood' AND t.bedroom_tier = 'all'
         ORDER BY t.borough ASC, t.area_name ASC`,
      )
      .all<Record<string, unknown>>(),
    db.prepare("SELECT * FROM borough_rent_seasonality ORDER BY borough ASC").all<Record<string, unknown>>(),
  ]);

  const payload: MetaResponse = {
    sources: (sourceRows.results ?? []).map((row) => ({
      sourceId: String(row.source_id),
      name: String(row.name),
      sourceUrl: nullableString(row.source_url),
      recordCount: Number(row.record_count ?? 0),
      retrievedOn: String(row.retrieved_on),
    })),
    boroughRentTrends: (boroughTrendRows.results ?? []).map((row) => ({
      borough: String(row.borough),
      month: String(row.month),
      medianAskingRent: nullableNumber(row.median_asking_rent),
      yoyChangePct: nullableNumber(row.yoy_change_pct),
    })),
    neighborhoodRentTrends: (neighborhoodTrendRows.results ?? []).map((row) => ({
      areaName: String(row.area_name),
      borough: nullableString(row.borough),
      month: String(row.month),
      medianAskingRent: nullableNumber(row.median_asking_rent),
      yoyChangePct: nullableNumber(row.yoy_change_pct),
    })),
    lowSeasons: (seasonRows.results ?? []).map(mapLowSeasonRow),
  };

  return jsonResponse(payload, { omitBody, cacheControl: "public, max-age=300" });
}
