import { findFit, type HouseholdNeed } from "../../shared/affordable-fit";
import { LARGEST_HOUSEHOLD } from "../../shared/income-limits";
import type { AffordableOpportunityItem, AffordableResponse } from "../../shared/types";
import {
  badRequest,
  jsonResponse,
  parseOffsetParam,
  parseOptionalBoolParam,
  parseOptionalEnumParam,
  parseOptionalIntParam,
} from "./http";
import { AMI_COLUMNS, mapAffordablePathwayRow } from "./query-helpers";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const AMI_TIER_KEYS = new Set(Object.keys(AMI_COLUMNS));

/**
 * Returns active open lotteries and NYCHDC re-rentals (including those without a matched BBL).
 * Never returns HPD `production` buildings that have no open lottery or re-rental, and excludes
 * lotteries whose closing date has already passed. With a household size and an income, the buildings whose notice
 * states limits that they pass come first.
 */
export async function findOpportunities(
  params: URLSearchParams,
  db: D1Database,
): Promise<{ ok: true; opportunities: AffordableOpportunityItem[] } | { ok: false; error: string }> {
  const beds = parseOptionalIntParam(params, "beds", { min: 0, max: 4 });
  if (!beds.ok) return beds;
  const adaptedOnly = parseOptionalBoolParam(params, "adaptedOnly");
  if (!adaptedOnly.ok) return adaptedOnly;
  const includeWaitingList = parseOptionalBoolParam(params, "includeWaitingList");
  if (!includeWaitingList.ok) return includeWaitingList;
  const income = parseOptionalIntParam(params, "income", { min: 0 });
  if (!income.ok) return income;
  const household = parseOptionalIntParam(params, "household", { min: 1, max: LARGEST_HOUSEHOLD });
  if (!household.ok) return household;
  const anyAge = parseOptionalBoolParam(params, "anyAge");
  if (!anyAge.ok) return anyAge;
  const amiTier = parseOptionalEnumParam(params, "amiTier", AMI_TIER_KEYS);
  if (!amiTier.ok) return amiTier;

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
  if (adaptedOnly.value === true) {
    clauses.push("(reserved_for IS NOT NULL OR adapted_for IS NOT NULL)");
  }
  if (anyAge.value === true) clauses.push("min_age IS NULL");
  if (ageLimit) {
    clauses.push("instr(LOWER(COALESCE(reserved_for, '') || ' ' || COALESCE(project_name, '')), ?) > 0");
    binds.push(ageLimit.toLowerCase());
  }

  const whereSql = `WHERE ${clauses.join(" AND ")}`;
  const rows = await db
    .prepare(
      `SELECT p.*, b.latitude, b.longitude
       FROM (SELECT * FROM affordable_pathways ${whereSql}) p
       LEFT JOIN buildings b ON b.bbl = p.bbl
       ORDER BY p.open_now DESC, p.lottery_end_date IS NULL, p.lottery_end_date ASC, p.rent_min ASC, p.project_name ASC`,
    )
    .bind(...binds)
    .all<Record<string, unknown>>();

  // The size, the income and the bedrooms must hold for one and the same home, which SQL could only check by taking the
  // JSON apart. The city has fewer than 200 buildings open at once, so this reads them all.
  const need: HouseholdNeed = { beds: beds.value, household: household.value, income: income.value };
  const passing = (rows.results ?? []).map(mapAffordablePathwayRow).flatMap((opportunity) => {
    const fit = findFit(opportunity, need);
    return fit === "no" ? [] : { opportunity, fit };
  });
  const sorted = [...passing.filter(({ fit }) => fit === "fits"), ...passing.filter(({ fit }) => fit === "maybe")];
  return { ok: true, opportunities: sorted.map(({ opportunity }) => opportunity) };
}

export async function handleAffordable(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return badRequest(limit.error, omitBody);
  const offset = parseOffsetParam(params);
  if (!offset.ok) return badRequest(offset.error, omitBody);
  const found = await findOpportunities(params, db);
  if (!found.ok) return badRequest(found.error, omitBody);
  const effectiveLimit = limit.value ?? DEFAULT_LIMIT;
  const effectiveOffset = offset.value ?? 0;

  const payload: AffordableResponse = {
    total: found.opportunities.length,
    limit: effectiveLimit,
    offset: effectiveOffset,
    opportunities: found.opportunities.slice(effectiveOffset, effectiveOffset + effectiveLimit),
  };
  return jsonResponse(payload, { omitBody });
}
