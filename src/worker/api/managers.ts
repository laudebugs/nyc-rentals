import type { ManagerDetailResponse, ManagerSummary } from "../../shared/types";
import { findAgents, normalizedNamesOf } from "./agents";
import { jsonResponse, notFound } from "./http";
import {
  mapApplicationPolicyRow,
  normalizeCompareName,
  nullableNumber,
  nullableString,
  slugifyManagerName,
} from "./query-helpers";

const MOST_BUILDINGS = 500;

export async function handleListManagers(db: D1Database, omitBody = false): Promise<Response> {
  const [policyRows, portalRows] = await Promise.all([
    db
      .prepare("SELECT * FROM entity_application_policies WHERE direct_leasing = 1 ORDER BY entity_name ASC")
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT p.firm_name, p.bbl FROM building_leasing_portals p JOIN buildings b ON b.bbl = p.bbl
         WHERE p.firm_name IS NOT NULL`,
      )
      .all<{ firm_name: string; bbl: string }>(),
  ]);

  const portalsByNorm = new Map<string, number>();
  for (const row of portalRows.results ?? []) {
    const key = normalizeCompareName(row.firm_name);
    if (key) portalsByNorm.set(key, (portalsByNorm.get(key) ?? 0) + 1);
  }

  const policies = policyRows.results ?? [];
  const agents = await findAgents(db, new Set(policies.flatMap((row) => [...normalizedNamesOf(row)])));
  const registered = await db
    .prepare(
      "SELECT be.bbl, be.entity_id FROM json_each(?) agent JOIN building_entities be ON be.entity_id = agent.value",
    )
    .bind(JSON.stringify(agents.map((agent) => agent.entity_id)))
    .all<{ bbl: string; entity_id: string }>();
  const nameByAgent = new Map(agents.map((agent) => [agent.entity_id, normalizeCompareName(agent.display_name)]));
  // A building may have both a leasing page and a registration, so the sets keep it from counting twice.
  const bblsByNorm = new Map<string, Set<string>>();
  const addBuilding = (name: string | undefined, bbl: string) => {
    if (name) bblsByNorm.set(name, (bblsByNorm.get(name) ?? new Set()).add(bbl));
  };
  for (const row of registered.results ?? []) addBuilding(nameByAgent.get(row.entity_id), row.bbl);
  for (const row of portalRows.results ?? []) addBuilding(normalizeCompareName(row.firm_name), row.bbl);

  const managers: ManagerSummary[] = policies.map((row) => {
    const names = [...normalizedNamesOf(row)];
    return {
      ...mapApplicationPolicyRow(row),
      portalCount: names.reduce((sum, name) => sum + (portalsByNorm.get(name) ?? 0), 0),
      buildingsCount: new Set(names.flatMap((name) => [...(bblsByNorm.get(name) ?? [])])).size,
    };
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
  const targetNormNames = normalizedNamesOf(matchedPolicy);

  const [portalRows, agents] = await Promise.all([
    db
      .prepare(
        `SELECT b.bbl, b.borough, b.address, b.latitude, b.longitude, b.units_res, p.portal_url, p.firm_name
         FROM building_leasing_portals p
         JOIN buildings b ON b.bbl = p.bbl
         WHERE p.firm_name IS NOT NULL
         ORDER BY b.units_res DESC`,
      )
      .all<Record<string, unknown>>(),
    findAgents(db, targetNormNames),
  ]);
  const matchingPortals = (portalRows.results ?? []).filter((row) =>
    targetNormNames.has(normalizeCompareName(nullableString(row.firm_name))),
  );
  const entityRows = await db
    .prepare(
      `SELECT DISTINCT b.bbl, b.borough, b.address, b.latitude, b.longitude, b.units_res, NULL AS portal_url
       FROM building_entities be
       JOIN buildings b ON b.bbl = be.bbl
       WHERE be.entity_id IN (SELECT value FROM json_each(?))
       ORDER BY b.units_res DESC`,
    )
    .bind(JSON.stringify(agents.map((agent) => agent.entity_id)))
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
  }

  const buildings = [...byBbl.values()].sort((one, other) => other.unitsRes - one.unitsRes);
  const payload: ManagerDetailResponse = {
    manager,
    total: buildings.length,
    buildings: buildings.slice(0, MOST_BUILDINGS),
  };
  return jsonResponse(payload, { omitBody });
}
