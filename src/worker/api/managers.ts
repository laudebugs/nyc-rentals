import type { ManagerDetailResponse, ManagerSummary } from "../../shared/types";
import { mapApplicationPolicyRow } from "./building-detail";
import { jsonResponse, normalizeCompareName, notFound, parseJsonStringArray, slugifyManagerName } from "./http";

export async function handleListManagers(db: D1Database, omitBody = false): Promise<Response> {
  const [policyRows, portalCountRows] = await Promise.all([
    db.prepare("SELECT * FROM entity_application_policies ORDER BY entity_name ASC").all<Record<string, unknown>>(),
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
    const aliases = parseJsonStringArray(row.aliases_json as string | null);
    let portalCount = countsByNorm.get(normalizeCompareName(policy.entityName)) ?? 0;
    if (portalCount === 0) {
      for (const alias of aliases) {
        portalCount = Math.max(portalCount, countsByNorm.get(normalizeCompareName(alias)) ?? 0);
      }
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
    return notFound("Manager not found", { slug });
  }

  const manager = mapApplicationPolicyRow(matchedPolicy);
  const aliases = parseJsonStringArray(matchedPolicy.aliases_json as string | null);
  const candidateNames = [manager.entityName, ...aliases].map((name) => name.trim()).filter(Boolean);
  const lowerPlaceholders = candidateNames.map(() => "LOWER(?)").join(", ");

  const [portalBuildings, entityBuildings] = await Promise.all([
    db
      .prepare(
        `SELECT b.bbl, b.borough, b.address, b.latitude, b.longitude, b.units_res, p.portal_url
         FROM building_leasing_portals p
         JOIN buildings b ON b.bbl = p.bbl
         WHERE LOWER(p.firm_name) IN (${lowerPlaceholders})
         ORDER BY b.units_res DESC
         LIMIT 500`,
      )
      .bind(...candidateNames)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT DISTINCT b.bbl, b.borough, b.address, b.latitude, b.longitude, b.units_res, NULL AS portal_url
         FROM building_entities be
         JOIN entities e ON e.entity_id = be.entity_id
         JOIN buildings b ON b.bbl = be.bbl
         WHERE LOWER(e.display_name) IN (${lowerPlaceholders})
         ORDER BY b.units_res DESC
         LIMIT 500`,
      )
      .bind(...candidateNames)
      .all<Record<string, unknown>>(),
  ]);

  const byBbl = new Map<string, ManagerDetailResponse["buildings"][number]>();
  for (const row of [...(portalBuildings.results ?? []), ...(entityBuildings.results ?? [])]) {
    const bbl = String(row.bbl);
    if (byBbl.has(bbl)) continue;
    byBbl.set(bbl, {
      bbl,
      borough: String(row.borough),
      address: row.address == null ? null : String(row.address),
      latitude: row.latitude == null ? null : Number(row.latitude),
      longitude: row.longitude == null ? null : Number(row.longitude),
      unitsRes: Number(row.units_res ?? 0),
      portalUrl: row.portal_url == null ? null : String(row.portal_url),
    });
  }

  const payload: ManagerDetailResponse = {
    manager,
    buildings: [...byBbl.values()],
  };
  return jsonResponse(payload, { omitBody });
}
