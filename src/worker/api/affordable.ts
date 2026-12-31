import type { AffordableResponse } from "../../shared/types";
import {
  badRequest,
  jsonResponse,
  parseOptionalBoolParam,
  parseOptionalEnumParam,
  parseOptionalIntParam,
} from "./http";
import { AMI_COLUMNS, mapAffordablePathwayRow } from "./query-helpers";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const AMI_TIER_KEYS = new Set(Object.keys(AMI_COLUMNS));

const BED_COLUMNS: Record<number, string> = {
  0: "studio_units",
  1: "br1_units",
  2: "br2_units",
  3: "br3_units",
  4: "br4plus_units",
};

/**
 * Returns active open lotteries and NYCHDC re-rentals (including those without a matched BBL).
 * Never returns HPD `production` buildings that have no open lottery or re-rental, and excludes
 * lotteries whose closing date has already passed.
 */
export async function handleAffordable(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const beds = parseOptionalIntParam(params, "beds", { min: 0, max: 4 });
  if (!beds.ok) return badRequest(beds.error, omitBody);
  const adaptedOnly = parseOptionalBoolParam(params, "adaptedOnly");
  if (!adaptedOnly.ok) return badRequest(adaptedOnly.error, omitBody);
  const includeWaitingList = parseOptionalBoolParam(params, "includeWaitingList");
  if (!includeWaitingList.ok) return badRequest(includeWaitingList.error, omitBody);
  const income = parseOptionalIntParam(params, "income", { min: 0 });
  if (!income.ok) return badRequest(income.error, omitBody);
  const anyAge = parseOptionalBoolParam(params, "anyAge");
  if (!anyAge.ok) return badRequest(anyAge.error, omitBody);
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return badRequest(limit.error, omitBody);
  const offset = parseOptionalIntParam(params, "offset", { min: 0 });
  if (!offset.ok) return badRequest(offset.error, omitBody);
  const amiTier = parseOptionalEnumParam(params, "amiTier", AMI_TIER_KEYS);
  if (!amiTier.ok) return badRequest(amiTier.error, omitBody);

  const borough = params.get("borough")?.trim() || null;
  const ageLimit = params.get("ageLimit")?.trim() || null;

  const clauses = [
    "pathway_kind IN ('open-lottery', 'nychdc-rerental')",
    "(pathway_kind != 'open-lottery' OR lottery_end_date IS NULL OR lottery_end_date >= date('now'))",
  ];
  const binds: unknown[] = [];

  if (includeWaitingList.value === false) {
    clauses.push("open_now = 1");
  } else {
    clauses.push("(open_now = 1 OR waiting_list = 1)");
  }
  if (borough) {
    clauses.push("LOWER(borough) = LOWER(?)");
    binds.push(borough);
  }
  if (amiTier.value) {
    clauses.push(`${AMI_COLUMNS[amiTier.value]} > 0`);
  }
  if (beds.value !== null) {
    // A notice names its sizes without counting the homes of each.
    clauses.push(`(${BED_COLUMNS[beds.value]} > 0 OR bed_sizes LIKE ?)`);
    binds.push(`%|${beds.value}|%`);
  }
  if (income.value !== null) {
    // A building that does not state its limits may still take this income.
    clauses.push("COALESCE(income_min, 0) <= ? AND (income_max IS NULL OR income_max >= ?)");
    binds.push(income.value, income.value);
  }
  if (adaptedOnly.value === true) {
    clauses.push("(reserved_for IS NOT NULL OR adapted_for IS NOT NULL)");
  }
  if (anyAge.value === true) clauses.push("min_age IS NULL");
  if (ageLimit) {
    clauses.push("instr(LOWER(COALESCE(reserved_for, '') || ' ' || COALESCE(project_name, '')), ?) > 0");
    binds.push(ageLimit.toLowerCase());
  }

  const whereSql = `WHERE ${clauses.join(" AND ")}`;
  const effectiveLimit = limit.value ?? DEFAULT_LIMIT;
  const effectiveOffset = offset.value ?? 0;

  const [countRow, rows] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS total FROM affordable_pathways ${whereSql}`)
      .bind(...binds)
      .first<{ total: number }>(),
    db
      .prepare(
        `SELECT p.*, b.latitude, b.longitude
         FROM (SELECT * FROM affordable_pathways ${whereSql}) p
         LEFT JOIN buildings b ON b.bbl = p.bbl
         ORDER BY p.open_now DESC, p.lottery_end_date IS NULL, p.lottery_end_date ASC, p.rent_min ASC, p.project_name ASC
         LIMIT ? OFFSET ?`,
      )
      .bind(...binds, effectiveLimit, effectiveOffset)
      .all<Record<string, unknown>>(),
  ]);

  const payload: AffordableResponse = {
    total: countRow?.total ?? 0,
    limit: effectiveLimit,
    offset: effectiveOffset,
    opportunities: (rows.results ?? []).map(mapAffordablePathwayRow),
  };
  return jsonResponse(payload, { omitBody });
}
