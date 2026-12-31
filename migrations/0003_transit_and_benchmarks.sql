-- NYC transit stops, building-to-nearest-transit index, public rent benchmarks
-- (ACS rent paid, StreetEasy median asking rent, HUD ZIP SAFMR), monthly trends,
-- and borough low-season rent calendar.

CREATE TABLE IF NOT EXISTS transit_stops (
  stop_id TEXT PRIMARY KEY,
  -- mode: subway | bus | rail | ferry | citibike
  mode TEXT NOT NULL,
  name TEXT NOT NULL,
  agency TEXT,
  -- bus service_class: local | sbs | express (NULL for non-bus modes)
  service_class TEXT,
  -- Citi Bike dock capacity (NULL for non-citibike modes)
  capacity INTEGER,
  lines_json TEXT,
  -- Pipe-delimited uppercase tokens (e.g. |A|C|E|) for LIKE '%|C|%' line filtering
  lines_search TEXT,
  color TEXT,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  lat_bucket INTEGER NOT NULL,
  lon_bucket INTEGER NOT NULL,
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transit_stops_mode_spatial
  ON transit_stops (mode, lat_bucket, lon_bucket);
CREATE INDEX IF NOT EXISTS idx_transit_stops_mode_class
  ON transit_stops (mode, service_class);

CREATE TABLE IF NOT EXISTS building_nearest_transit (
  bbl TEXT NOT NULL,
  mode TEXT NOT NULL,
  stop_id TEXT NOT NULL,
  stop_name TEXT NOT NULL,
  lines_json TEXT,
  distance_m INTEGER NOT NULL,
  walk_minutes INTEGER NOT NULL,
  PRIMARY KEY (bbl, mode)
);

CREATE INDEX IF NOT EXISTS idx_nearest_transit_mode_walk
  ON building_nearest_transit (mode, walk_minutes);
CREATE INDEX IF NOT EXISTS idx_nearest_transit_stop
  ON building_nearest_transit (stop_id);

CREATE TABLE IF NOT EXISTS rent_benchmarks (
  benchmark_id TEXT PRIMARY KEY,
  -- source_kind: acs_rent_paid | streeteasy_asking | hud_safmr | hud_area_fmr
  source_kind TEXT NOT NULL,
  metric_label TEXT NOT NULL,
  -- geo_level: tract | neighborhood | borough | city | zip | metro
  geo_level TEXT NOT NULL,
  geo_key TEXT NOT NULL,
  borough TEXT,
  fiscal_year INTEGER,
  as_of_period TEXT,
  rent_all INTEGER,
  rent_studio INTEGER,
  rent_1br INTEGER,
  rent_2br INTEGER,
  rent_3br INTEGER,
  rent_4br INTEGER,
  yoy_change_pct REAL,
  source_url TEXT,
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rent_benchmarks_lookup
  ON rent_benchmarks (source_kind, geo_level, geo_key);
CREATE INDEX IF NOT EXISTS idx_rent_benchmarks_borough
  ON rent_benchmarks (borough, source_kind);

CREATE TABLE IF NOT EXISTS neighborhood_rent_trends (
  trend_id TEXT PRIMARY KEY,
  area_name TEXT NOT NULL,
  -- area_type: neighborhood | borough | city
  area_type TEXT NOT NULL,
  borough TEXT,
  -- bedroom_tier: all | studio | 1 | 2 | 3+
  bedroom_tier TEXT NOT NULL,
  month TEXT NOT NULL,
  median_asking_rent INTEGER,
  yoy_change_pct REAL,
  source_url TEXT,
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rent_trends_area
  ON neighborhood_rent_trends (area_name, bedroom_tier, month);
CREATE INDEX IF NOT EXISTS idx_rent_trends_borough
  ON neighborhood_rent_trends (borough, area_type, bedroom_tier, month);

CREATE TABLE IF NOT EXISTS borough_rent_seasonality (
  borough TEXT PRIMARY KEY,
  bedroom_tier TEXT NOT NULL DEFAULT 'all',
  -- 1-12 calendar months; may wrap across Dec->Jan (e.g. 11..3)
  low_season_start_month INTEGER NOT NULL,
  low_season_end_month INTEGER NOT NULL,
  low_season_months_json TEXT NOT NULL,
  sample_years INTEGER NOT NULL,
  computed_on TEXT NOT NULL
);
