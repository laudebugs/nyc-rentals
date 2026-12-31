/**
 * Refreshes `entity_violation_rates`: the open violations per 100 homes of each managing agent.
 * It must give the same values as `computeManagerViolationRates` in `scripts/ingest/ingest_building_record.mjs`.
 */

/**
 * The FROM and WHERE of both queries: one row per managing agent and building, as `link`, `record` and `building`.
 * Buildings that are not on the HPD register have no counts, so they are left out.
 */
const FROM_MANAGED_REGISTERED_BUILDINGS_SQL = `
  FROM building_entities AS link
  JOIN building_record AS record ON record.bbl = link.bbl
  JOIN buildings AS building ON building.bbl = link.bbl
  WHERE link.role = 'agent' AND record.hpd_registered = 1 AND record.open_violations_total IS NOT NULL`;

/** A division by zero gives NULL in SQLite, so a manager whose buildings have no known homes gets no rate. */
const UPSERT_RATES_SQL = `
  INSERT INTO entity_violation_rates (
    entity_id, registered_buildings_count, registered_units_count, open_violations_total, open_violations_c,
    open_violations_per_100_units, computed_at
  )
  SELECT
    link.entity_id,
    COUNT(*),
    SUM(building.units_res),
    SUM(record.open_violations_total),
    COALESCE(SUM(record.open_violations_c), 0),
    ROUND(CAST(SUM(record.open_violations_total) AS REAL) / SUM(building.units_res) * 100, 2),
    ?
  ${FROM_MANAGED_REGISTERED_BUILDINGS_SQL}
  GROUP BY link.entity_id
  ON CONFLICT(entity_id) DO UPDATE SET
    registered_buildings_count = excluded.registered_buildings_count,
    registered_units_count = excluded.registered_units_count,
    open_violations_total = excluded.open_violations_total,
    open_violations_c = excluded.open_violations_c,
    open_violations_per_100_units = excluded.open_violations_per_100_units,
    computed_at = excluded.computed_at`;

/** Drops managers who no longer have a registered building. */
const DELETE_FORMER_MANAGERS_SQL = `
  DELETE FROM entity_violation_rates
  WHERE entity_id NOT IN (SELECT link.entity_id ${FROM_MANAGED_REGISTERED_BUILDINGS_SQL})`;

/** Reads the counts in `building_record`, so call it after they are written. */
export async function refreshManagerViolationRates(db: D1Database, computedOn: string): Promise<void> {
  await db.batch([db.prepare(DELETE_FORMER_MANAGERS_SQL), db.prepare(UPSERT_RATES_SQL).bind(computedOn)]);
}
