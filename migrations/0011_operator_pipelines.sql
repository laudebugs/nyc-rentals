-- Seed five direct no-fee NYC residential operator pipelines ported from round-2 recipes.

INSERT OR IGNORE INTO ingestion_pipelines (
  pipeline_id, name, description, cadence, cadence_hours, enabled, source_url
) VALUES
  (
    'avalonbay-communities',
    'AvalonBay Communities (Direct)',
    'Daily unit-level sync of available NYC apartments and forward move-in dates from AvalonBay Communities.',
    'daily',
    24,
    1,
    'https://new.avaloncommunities.com/new-york/new-york-city-apartments/'
  ),
  (
    'rockrose',
    'Rockrose Development (Direct)',
    'Daily availability sync of direct no-fee apartments from Rockrose Development.',
    'daily',
    24,
    1,
    'https://rockrose.com/availabilities/'
  ),
  (
    'related-rentals',
    'Related Rentals (Direct)',
    'Daily NYC availability sync of direct no-fee apartments and move-in dates from Related Rentals.',
    'daily',
    24,
    1,
    'https://www.relatedrentals.com/search?city[]=New%20York%20City'
  ),
  (
    'stonehenge-nyc',
    'Stonehenge NYC (Direct)',
    'Daily JSON-LD availability sync of direct no-fee apartments from Stonehenge NYC.',
    'daily',
    24,
    1,
    'https://www.stonehengenyc.com/apartments'
  ),
  (
    'udr',
    'UDR NYC Apartments (Direct)',
    'Daily floor-plan availability sync across UDR New York City apartment communities.',
    'daily',
    24,
    1,
    'https://www.udr.com/new-york-city-apartments/'
  );
