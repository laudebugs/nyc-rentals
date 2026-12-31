import type { ManagerDetailResponse, ManagerSummary } from "../../shared/types";
import { jsonResponse, notFound, parseJsonStringArray } from "./http";
import {
  mapApplicationPolicyRow,
  normalizeCompareName,
  nullableNumber,
  nullableString,
  slugifyManagerName,
} from "./query-helpers";

export async function handleListManagers(db: D1Database, omitBody = false): Promise<Response> {
  const [policyRows, portalCountRows] = await Promise.all([
    db
      .prepare("SELECT * FROM entity_application_policies WHERE direct_leasing = 1 ORDER BY entity_name ASC")
      .all<Record<string, unknown>>(),
    db
      .prepare(
        "SELECT firm_name, COUNT(*) AS portal_count FROM building_leasing_portals WHERE firm_name IS NOT NULL GROUP BY firm_name",
      )
      .all<{ firm_name: string; portal_count: number }>(),
  ]);

  const countsByNorm = new Map<string, number>();
  for (const row of portalCountRows.results ?? []) {
    const key = normalizeCompareName(row.firm_name);
    if (key) countsByNorm.set(key, (countsByNorm.get(key) ?? 0) + row.portal_count);
  }

  const managers: ManagerSummary[] = (policyRows.results ?? []).map((row) => {
    const policy = mapApplicationPolicyRow(row);
    const aliases = parseJsonStringArray(nullableString(row.aliases_json));
    const distinctNormNames = new Set([policy.entityName, ...aliases].map(normalizeCompareName).filter(Boolean));
    let portalCount = 0;
    for (const norm of distinctNormNames) {
      portalCount += countsByNorm.get(norm) ?? 0;
    }
    return { ...policy, portalCount };
  });

  return jsonResponse({ total: managers.length, managers }, { omitBody });
}

export async function handleManagerDetail(slug: string, db: D1Database, omitBody = false): Promise<Response> {
  const normalizedSlug = slug.trim().toLowerCase();
  const policyRows = await db.prepare("SELECT * FROM entity_application_policies").all<Record<string, unknown>>();
  const matchedPolicy = (policyRows.results ?? []).find(
    (row) => slugifyManagerName(String(row.entity_name)) === normalizedSlug,
  );
  if (!matchedPolicy) {
    return notFound("Manager not found", { slug }, omitBody);
  }

  const manager = mapApplicationPolicyRow(matchedPolicy);
  const aliases = parseJsonStringArray(nullableString(matchedPolicy.aliases_json));
  const targetNormNames = new Set([manager.entityName, ...aliases].map(normalizeCompareName).filter(Boolean));

  const [portalRows, agentRows] = await Promise.all([
    db
      .prepare(
        `SELECT b.bbl, b.borough, b.address, b.latitude, b.longitude, b.units_res, p.portal_url, p.firm_name
         FROM building_leasing_portals p
         JOIN buildings b ON b.bbl = p.bbl
         WHERE p.firm_name IS NOT NULL
         ORDER BY b.units_res DESC`,
      )
      .all<Record<string, unknown>>(),
    db
      .prepare("SELECT entity_id, display_name FROM entities WHERE entity_kind = 'agent'")
      .all<{ entity_id: string; display_name: string }>(),
  ]);
  const matchingPortals = (portalRows.results ?? []).filter((row) =>
    targetNormNames.has(normalizeCompareName(nullableString(row.firm_name))),
  );
  // One firm is registered under a few spellings. Their ids go in as JSON because D1 allows only 100 bound values.
  const agentIds = (agentRows.results ?? [])
    .filter((row) => targetNormNames.has(normalizeCompareName(row.display_name)))
    .map((row) => row.entity_id);
  const entityRows = await db
    .prepare(
      `SELECT DISTINCT b.bbl, b.borough, b.address, b.latitude, b.longitude, b.units_res, NULL AS portal_url
       FROM building_entities be
       JOIN buildings b ON b.bbl = be.bbl
       WHERE be.entity_id IN (SELECT value FROM json_each(?))
       ORDER BY b.units_res DESC`,
    )
    .bind(JSON.stringify(agentIds))
    .all<Record<string, unknown>>();

  // Portal rows must precede entity rows so a known portalUrl takes precedence over NULL.
  const byBbl = new Map<string, ManagerDetailResponse["buildings"][number]>();
  for (const row of [...matchingPortals, ...(entityRows.results ?? [])]) {
    const bbl = String(row.bbl);
    if (byBbl.has(bbl)) continue;
    byBbl.set(bbl, {
      bbl,
      borough: String(row.borough),
      address: nullableString(row.address),
      latitude: nullableNumber(row.latitude),
      longitude: nullableNumber(row.longitude),
      unitsRes: Number(row.units_res ?? 0),
      portalUrl: nullableString(row.portal_url),
    });
    if (byBbl.size >= 500) break;
  }

  const payload: ManagerDetailResponse = { manager, buildings: [...byBbl.values()] };
  return jsonResponse(payload, { omitBody });
}
