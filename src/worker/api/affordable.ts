import type { AffordableResponse } from "../../shared/types";
import { mapAffordablePathwayRow } from "./building-detail";
import { badRequest, jsonResponse, parseOptionalBoolParam, parseOptionalIntParam } from "./http";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const AMI_COLUMNS: Record<string, string> = {
  eli: "eli_units",
  vli: "vli_units",
  li: "li_units",
  mi: "mi_units",
  mid: "mid_units",
};

const BED_COLUMNS: Record<number, string> = {
  0: "studio_units",
  1: "br1_units",
  2: "br2_units",
  3: "br3_units",
  4: "br4plus_units",
};

/**
 * Returns active open lotteries and NYCHDC re-rentals (including those without a matched BBL).
 * Never returns HPD `production` buildings that have no open lottery or re-rental.
 */
export async function handleAffordable(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const beds = parseOptionalIntParam(params, "beds", { min: 0, max: 4 });
  if (!beds.ok) return badRequest(beds.error);
  const adaptedOnly = parseOptionalBoolParam(params, "adaptedOnly");
  if (!adaptedOnly.ok) return badRequest(adaptedOnly.error);
  const includeWaitingList = parseOptionalBoolParam(params, "includeWaitingList");
  if (!includeWaitingList.ok) return badRequest(includeWaitingList.error);
  const limit = parseOptionalIntParam(params, "limit", { min: 1, max: MAX_LIMIT });
  if (!limit.ok) return badRequest(limit.error);
  const offset = parseOptionalIntParam(params, "offset", { min: 0 });
  if (!offset.ok) return badRequest(offset.error);

  const borough = params.get("borough")?.trim() || null;
  const amiTier = params.get("amiTier")?.trim().toLowerCase() || null;
  if (amiTier && !AMI_COLUMNS[amiTier]) {
    return badRequest(`Invalid amiTier: ${amiTier}`);
  }
  const ageLimit = params.get("ageLimit")?.trim() || null;

  const clauses = ["pathway_kind IN ('open-lottery', 'nychdc-rerental')"];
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
  if (amiTier) {
    clauses.push(`${AMI_COLUMNS[amiTier]} > 0`);
  }
  if (beds.value !== null) {
    clauses.push(`${BED_COLUMNS[beds.value]} > 0`);
  }
  if (adaptedOnly.value === true) {
    clauses.push("reserved_for IS NOT NULL");
  }
  if (ageLimit) {
    clauses.push("LOWER(COALESCE(reserved_for, '') || ' ' || COALESCE(project_name, '')) LIKE ?");
    binds.push(`%${ageLimit.toLowerCase()}%`);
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
        `SELECT * FROM affordable_pathways
         ${whereSql}
         ORDER BY open_now DESC, lottery_end_date ASC, project_name ASC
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
