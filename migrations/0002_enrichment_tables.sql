-- Enrichment tables for direct-leasing portals, landlord application policies,
-- affordable/Mitchell-Lama/NYCHA/NYCHDC pathways, building category, amenities,
-- and ACRIS/DPS verification freshness.

ALTER TABLE buildings ADD COLUMN building_category TEXT NOT NULL DEFAULT 'unknown';

CREATE INDEX IF NOT EXISTS idx_buildings_category
  ON buildings (building_category, borough);

CREATE TABLE IF NOT EXISTS building_leasing_portals (
  portal_id TEXT PRIMARY KEY,
  bbl TEXT,
  address_raw TEXT,
  portal_url TEXT NOT NULL,
  portal_type TEXT,
  firm_name TEXT,
  match_confidence TEXT,
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_leasing_portals_bbl
  ON building_leasing_portals (bbl);

CREATE TABLE IF NOT EXISTS entity_application_policies (
  policy_id TEXT PRIMARY KEY,
  entity_name TEXT NOT NULL,
  aliases_json TEXT,
  direct_leasing INTEGER NOT NULL DEFAULT 1,
  leasing_phone TEXT,
  leasing_email TEXT,
  leasing_url TEXT,
  accessibility_url TEXT,
  income_multiple TEXT,
  guarantor_policy TEXT,
  application_fee TEXT,
  pet_policy TEXT,
  required_docs_json TEXT,
  source_url TEXT NOT NULL,
  policy_source_url TEXT,
  retrieved_on TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS affordable_pathways (
  pathway_id TEXT PRIMARY KEY,
  bbl TEXT,
  -- pathway_kind: production | open-lottery | nychdc-rerental | nycha | mitchell-lama-manager | housing-connect-pql
  pathway_kind TEXT NOT NULL,
  project_name TEXT,
  address_raw TEXT,
  borough TEXT,
  zip TEXT,
  is_mitchell_lama INTEGER NOT NULL DEFAULT 0,
  is_housing_connect_pql INTEGER NOT NULL DEFAULT 0,
  nychdc_rerental INTEGER NOT NULL DEFAULT 0,
  is_nycha INTEGER NOT NULL DEFAULT 0,
  nycha_privately_managed INTEGER NOT NULL DEFAULT 0,
  extended_affordability INTEGER NOT NULL DEFAULT 0,
  -- NYC AMI bands: Extremely Low (eli), Very Low (vli), Low (li), Moderate (mi), Middle (mid)
  eli_units INTEGER,
  vli_units INTEGER,
  li_units INTEGER,
  mi_units INTEGER,
  mid_units INTEGER,
  studio_units INTEGER,
  br1_units INTEGER,
  br2_units INTEGER,
  br3_units INTEGER,
  br4plus_units INTEGER,
  total_affordable_units INTEGER,
  lottery_url TEXT,
  lottery_end_date TEXT,
  open_now INTEGER NOT NULL DEFAULT 0,
  waiting_list INTEGER NOT NULL DEFAULT 0,
  income_min INTEGER,
  income_max INTEGER,
  reserved_for TEXT,
  apply_email TEXT,
  apply_phone TEXT,
  notice_month TEXT,
  notice_pdf_url TEXT,
  source_url TEXT,
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_affordable_pathways_bbl
  ON affordable_pathways (bbl);
CREATE INDEX IF NOT EXISTS idx_affordable_pathways_kind
  ON affordable_pathways (pathway_kind, open_now);
CREATE INDEX IF NOT EXISTS idx_affordable_pathways_nycha
  ON affordable_pathways (is_nycha, nycha_privately_managed);

CREATE TABLE IF NOT EXISTS building_attributes_and_freshness (
  bbl TEXT PRIMARY KEY,
  amenities_json TEXT,
  last_deed_date TEXT,
  deed_document_id TEXT,
  hpd_stale_flag INTEGER NOT NULL DEFAULT 0,
  new_deed_flag INTEGER NOT NULL DEFAULT 0,
  dps_submetered INTEGER,
  dps_doc_url TEXT,
  source_url TEXT,
  retrieved_on TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_freshness_flags
  ON building_attributes_and_freshness (new_deed_flag, hpd_stale_flag);
