-- The 2020 census tract of each building, as the 11-digit GEOID that rent_benchmarks.geo_key holds for ACS rent paid.
-- NULL when PLUTO gives no tract. scripts/ingest/ingest_census_tracts.mjs fills it.
ALTER TABLE buildings ADD COLUMN census_tract TEXT;
