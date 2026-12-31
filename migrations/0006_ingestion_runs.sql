-- Ingestion pipeline registry, cursor state, and per-run execution logs for
-- Cloudflare Workers Cron Triggers and the Access-protected /admin dashboard.

CREATE TABLE IF NOT EXISTS ingestion_pipelines (
  pipeline_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  -- cadence: daily | weekly | monthly | manual
  cadence TEXT NOT NULL,
  cadence_hours INTEGER NOT NULL DEFAULT 24,
  enabled INTEGER NOT NULL DEFAULT 1,
  source_url TEXT NOT NULL,
  cursor_json TEXT,
  last_run_id TEXT,
  -- last_status: running | succeeded | failed | dry_run
  last_status TEXT,
  last_run_at TEXT,
  last_success_at TEXT,
  next_due_at TEXT
);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  run_id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL,
  -- trigger: cron | manual
  trigger TEXT NOT NULL,
  dry_run INTEGER NOT NULL DEFAULT 0,
  -- status: running | succeeded | failed | dry_run
  status TEXT NOT NULL,
  triggered_by TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  duration_ms INTEGER,
  records_fetched INTEGER NOT NULL DEFAULT 0,
  records_upserted INTEGER NOT NULL DEFAULT 0,
  records_skipped INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  meta_json TEXT,
  FOREIGN KEY (pipeline_id) REFERENCES ingestion_pipelines (pipeline_id)
);

CREATE INDEX IF NOT EXISTS idx_ingestion_runs_pipeline
  ON ingestion_runs (pipeline_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_ingestion_runs_started
  ON ingestion_runs (started_at DESC);

-- Seed the five Worker-safe public-API pipelines.
INSERT OR IGNORE INTO ingestion_pipelines (
  pipeline_id, name, description, cadence, cadence_hours, enabled, source_url
) VALUES
  (
    'nychdc-rerentals',
    'NYCHDC Re-Rentals',
    'Active NYCHDC affordable re-rental opportunities from the public Drupal JSON API.',
    'daily',
    24,
    1,
    'https://www.nychdc.com/api/re-rentals'
  ),
  (
    'housing-connect-lotteries',
    'Housing Connect Open Lotteries',
    'Active NYC Housing Connect lotteries with unexpired closing dates from NYC Open Data.',
    'daily',
    24,
    1,
    'https://data.cityofnewyork.us/resource/vy5i-a666.json'
  ),
  (
    'citibike-stations',
    'Citi Bike Stations (GBFS)',
    'Live Citi Bike station locations and dock capacities from the public GBFS feed.',
    'weekly',
    168,
    1,
    'https://gbfs.citibikenyc.com/gbfs/en/station_information.json'
  ),
  (
    'hpd-building-record',
    'HPD Violations & Heat Complaints',
    'Resumable batch sync of open HPD housing violations and 12-month heat complaints.',
    'daily',
    24,
    1,
    'https://data.cityofnewyork.us/resource/wvxf-dwi5.json'
  ),
  (
    'acris-recent-deeds',
    'ACRIS Recent Deeds',
    'Incremental NYC ACRIS deed filings to flag new deeds and stale HPD registrations.',
    'weekly',
    168,
    1,
    'https://data.cityofnewyork.us/resource/bnx9-e6tj.json'
  );
