-- Court cases, renovation permits and evictions by building, and the past times on the market of each listing.

-- Only buildings with at least one of them have a row. A building without a row has none, as of the last run of the
-- `building-signals` pipeline, whose day is in `data_sources`.
CREATE TABLE IF NOT EXISTS building_signals (
  bbl TEXT PRIMARY KEY,
  court_cases_24m INTEGER NOT NULL DEFAULT 0,
  court_cases_open INTEGER NOT NULL DEFAULT 0,
  renovation_jobs_12m INTEGER NOT NULL DEFAULT 0,
  evictions_24m INTEGER NOT NULL DEFAULT 0
);

-- A listing that left the market and came back. The time it is on the market now stays in `listings`.
CREATE TABLE IF NOT EXISTS listing_episodes (
  listing_key TEXT NOT NULL,
  -- 1 for the first time on the market.
  episode_number INTEGER NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  -- The first day on which the listing was missing.
  off_market_date TEXT,
  PRIMARY KEY (listing_key, episode_number)
);

INSERT OR IGNORE INTO ingestion_pipelines (
  pipeline_id, name, description, cadence, cadence_hours, enabled, source_url
) VALUES (
  'building-signals',
  'Court Cases, Permits & Evictions',
  'Daily count of housing court cases, renovation permits and marshal evictions for each building.',
  'daily',
  24,
  1,
  'https://data.cityofnewyork.us/resource/59kj-x8nc.json'
);
