-- Building record signals per BBL: open HPD housing violations (total and Class A/B/C),
-- trailing 12-month heat/hot-water complaints, and latest bedbug filing (with filing year).
-- Unregistered buildings (hpd_registered = 0) keep NULL counts so screens show "no record"
-- instead of implying zero issues.

CREATE TABLE IF NOT EXISTS building_record (
  bbl TEXT PRIMARY KEY,
  hpd_registered INTEGER NOT NULL DEFAULT 0,
  open_violations_total INTEGER,
  open_violations_a INTEGER,
  open_violations_b INTEGER,
  open_violations_c INTEGER,
  heat_complaints_12m INTEGER,
  bedbug_infested_units INTEGER,
  bedbug_filing_year INTEGER,
  violations_checked_at TEXT,
  complaints_checked_at TEXT,
  bedbug_checked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_building_record_violations
  ON building_record (hpd_registered, open_violations_c, open_violations_total);
CREATE INDEX IF NOT EXISTS idx_building_record_heat
  ON building_record (heat_complaints_12m);
CREATE INDEX IF NOT EXISTS idx_building_record_bedbugs
  ON building_record (bedbug_infested_units);

-- Managing-agent open violation rates per 100 residential units, computed across
-- HPD-registered buildings only.
CREATE TABLE IF NOT EXISTS entity_violation_rates (
  entity_id TEXT PRIMARY KEY,
  registered_buildings_count INTEGER NOT NULL DEFAULT 0,
  registered_units_count INTEGER NOT NULL DEFAULT 0,
  open_violations_total INTEGER NOT NULL DEFAULT 0,
  open_violations_c INTEGER NOT NULL DEFAULT 0,
  open_violations_per_100_units REAL,
  computed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entity_violation_rates_rate
  ON entity_violation_rates (open_violations_per_100_units);
