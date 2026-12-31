-- Initial D1 schema for NYC Rentals: apartment buildings (3+ units),
-- owner/agent portfolio entities with published business contacts only,
-- cleaned listings (nullable bbl for area-only listings), and data provenance.

CREATE TABLE IF NOT EXISTS buildings (
  bbl TEXT PRIMARY KEY,
  bin TEXT,
  borough TEXT NOT NULL,
  address TEXT,
  zipcode TEXT,
  latitude REAL,
  longitude REAL,
  lat_bucket INTEGER,
  lon_bucket INTEGER,
  cd TEXT,
  nta TEXT,
  bldg_class TEXT,
  units_res INTEGER NOT NULL DEFAULT 0,
  units_total INTEGER NOT NULL DEFAULT 0,
  num_floors REAL,
  year_built INTEGER,
  is_condo INTEGER NOT NULL DEFAULT 0,
  condo_no TEXT,
  rgb_stabilized INTEGER NOT NULL DEFAULT 0,
  hpd_registration_id TEXT,
  hpd_building_id TEXT,
  hpd_last_registration_date TEXT,
  hpd_registration_end_date TEXT,
  owner_name_raw TEXT,
  owner_tier TEXT NOT NULL DEFAULT 'unknown',
  agent_tier TEXT NOT NULL DEFAULT 'self-managed',
  observed_rent_min INTEGER,
  observed_rent_median INTEGER,
  observed_rent_max INTEGER,
  observed_listing_count INTEGER NOT NULL DEFAULT 0,
  active_listing_count INTEGER NOT NULL DEFAULT 0,
  forward_dated_count INTEGER NOT NULL DEFAULT 0,
  has_direct_contact INTEGER NOT NULL DEFAULT 0,
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_buildings_spatial
  ON buildings (lat_bucket, lon_bucket);
CREATE INDEX IF NOT EXISTS idx_buildings_borough_units
  ON buildings (borough, units_res);
CREATE INDEX IF NOT EXISTS idx_buildings_tiers
  ON buildings (owner_tier, agent_tier);
CREATE INDEX IF NOT EXISTS idx_buildings_stabilized
  ON buildings (rgb_stabilized, borough);
CREATE INDEX IF NOT EXISTS idx_buildings_zipcode
  ON buildings (zipcode);

CREATE TABLE IF NOT EXISTS entities (
  entity_id TEXT PRIMARY KEY,
  entity_kind TEXT NOT NULL,
  display_name TEXT NOT NULL,
  entity_class TEXT,
  is_mortgage_servicer INTEGER NOT NULL DEFAULT 0,
  buildings_count INTEGER NOT NULL DEFAULT 0,
  units_count INTEGER NOT NULL DEFAULT 0,
  portfolio_tier TEXT NOT NULL,
  business_phone TEXT,
  business_email TEXT,
  website TEXT,
  contact_page_url TEXT,
  apply_url TEXT,
  business_address TEXT,
  business_zip TEXT,
  contact_source_url TEXT,
  contact_source_type TEXT NOT NULL DEFAULT 'none',
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entities_kind_tier
  ON entities (entity_kind, portfolio_tier);
CREATE INDEX IF NOT EXISTS idx_entities_servicer
  ON entities (is_mortgage_servicer);

CREATE TABLE IF NOT EXISTS building_entities (
  bbl TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (bbl, entity_id, role),
  FOREIGN KEY (bbl) REFERENCES buildings (bbl),
  FOREIGN KEY (entity_id) REFERENCES entities (entity_id)
);

CREATE INDEX IF NOT EXISTS idx_building_entities_entity
  ON building_entities (entity_id);

CREATE TABLE IF NOT EXISTS listings (
  listing_key TEXT PRIMARY KEY,
  platform_id TEXT NOT NULL,
  platform_listing_id TEXT,
  listing_url TEXT NOT NULL,
  bbl TEXT,
  raw_bbl TEXT,
  billing_bbl TEXT,
  bin TEXT,
  geo_valid INTEGER NOT NULL DEFAULT 1,
  address_raw TEXT,
  address_normalised TEXT,
  unit TEXT,
  borough TEXT,
  zip TEXT,
  rent INTEGER,
  beds REAL,
  baths REAL,
  sqft INTEGER,
  lister_name TEXT,
  lister_contact TEXT,
  lister_role TEXT NOT NULL DEFAULT 'unknown',
  apply_url TEXT,
  date_listed TEXT,
  available_date TEXT,
  available_immediate INTEGER NOT NULL DEFAULT 0,
  move_out_date TEXT,
  fees_as_stated TEXT,
  availability_tier TEXT NOT NULL DEFAULT 'claimed',
  status TEXT NOT NULL DEFAULT 'active',
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  off_market_date TEXT,
  episode_count INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_listings_bbl_status
  ON listings (bbl, status);
CREATE INDEX IF NOT EXISTS idx_listings_area
  ON listings (borough, status, rent);
CREATE INDEX IF NOT EXISTS idx_listings_dates
  ON listings (available_date, move_out_date);

CREATE TABLE IF NOT EXISTS data_sources (
  source_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_url TEXT,
  record_count INTEGER NOT NULL DEFAULT 0,
  retrieved_on TEXT NOT NULL
);
