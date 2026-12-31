import type { LowSeasonWindow, MetaResponse, TransitResponse, TransitStopItem } from "../../shared/types";
import { badRequest, jsonResponse, parseBboxParam, parseJsonStringArray, parseOptionalIntParam } from "./http";

const TRANSIT_MODES = new Set(["subway", "bus", "rail", "ferry", "citibike"]);
const BUS_CLASSES = new Set(["local", "sbs", "express"]);
const SPATIAL_BUCKET_SCALE = 100;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 500;

export async function handleTransit(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const bbox = parseBboxParam(params.get("bbox"));
  if (!bbox.ok) return badRequest(bbox.error);
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return badRequest(limit.error);

  const mode = params.get("mode")?.trim().toLowerCase() || null;
  if (mode && !TRANSIT_MODES.has(mode)) {
    return badRequest(`Invalid mode: ${mode}`);
  }
  const busClass = params.get("busClass")?.trim().toLowerCase() || null;
  if (busClass && !BUS_CLASSES.has(busClass)) {
    return badRequest(`Invalid busClass: ${busClass}`);
  }
  const line = params.get("line")?.trim().toUpperCase() || null;

  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (bbox.value) {
    clauses.push("lat_bucket BETWEEN ? AND ? AND lon_bucket BETWEEN ? AND ?");
    binds.push(
      Math.floor(bbox.value.south * SPATIAL_BUCKET_SCALE),
      Math.floor(bbox.value.north * SPATIAL_BUCKET_SCALE),
      Math.floor(bbox.value.west * SPATIAL_BUCKET_SCALE),
      Math.floor(bbox.value.east * SPATIAL_BUCKET_SCALE),
    );
    clauses.push("latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?");
    binds.push(bbox.value.south, bbox.value.north, bbox.value.west, bbox.value.east);
  }
  if (mode) {
    clauses.push("mode = ?");
    binds.push(mode);
  }
  if (busClass) {
    clauses.push("service_class = ?");
    binds.push(busClass);
  }
  if (line) {
    clauses.push("lines_search LIKE ?");
    binds.push(`%|${line}|%`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const effectiveLimit = limit.value ?? DEFAULT_LIMIT;

  const rows = await db
    .prepare(
      `SELECT stop_id, mode, name, agency, service_class, capacity, lines_json, color, latitude, longitude
       FROM transit_stops
       ${whereSql}
       ORDER BY mode ASC, name ASC
       LIMIT ?`,
    )
    .bind(...binds, effectiveLimit)
    .all<Record<string, unknown>>();

  const stops: TransitStopItem[] = (rows.results ?? []).map((row) => ({
    stopId: String(row.stop_id),
    mode: String(row.mode),
    name: String(row.name),
    agency: row.agency == null ? null : String(row.agency),
    serviceClass: row.service_class == null ? null : String(row.service_class),
    capacity: row.capacity == null ? null : Number(row.capacity),
    lines: parseJsonStringArray(row.lines_json as string | null),
    color: row.color == null ? null : String(row.color),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));

  const payload: TransitResponse = { total: stops.length, stops };
  return jsonResponse(payload, { omitBody, cacheControl: "public, max-age=300" });
}

export async function handleMeta(db: D1Database, omitBody = false): Promise<Response> {
  const [sourceRows, trendRows, seasonRows] = await Promise.all([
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
    db.prepare("SELECT * FROM borough_rent_seasonality ORDER BY borough ASC").all<Record<string, unknown>>(),
  ]);

  const lowSeasons: LowSeasonWindow[] = (seasonRows.results ?? []).map((row) => ({
    borough: String(row.borough),
    startMonth: Number(row.low_season_start_month),
    endMonth: Number(row.low_season_end_month),
    months: parseJsonStringArray(row.low_season_months_json as string | null).map(Number),
    sampleYears: Number(row.sample_years),
  }));

  const payload: MetaResponse = {
    sources: (sourceRows.results ?? []).map((row) => ({
      sourceId: String(row.source_id),
      name: String(row.name),
      sourceUrl: row.source_url == null ? null : String(row.source_url),
      recordCount: Number(row.record_count ?? 0),
      retrievedOn: String(row.retrieved_on),
    })),
    boroughRentTrends: (trendRows.results ?? []).map((row) => ({
      borough: String(row.borough),
      month: String(row.month),
      medianAskingRent: row.median_asking_rent == null ? null : Number(row.median_asking_rent),
      yoyChangePct: row.yoy_change_pct == null ? null : Number(row.yoy_change_pct),
    })),
    lowSeasons,
  };

  return jsonResponse(payload, { omitBody, cacheControl: "public, max-age=300" });
}
