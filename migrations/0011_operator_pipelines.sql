-- Register five direct no-fee NYC residential operator Cloudflare Cron pipelines.

INSERT OR IGNORE INTO ingestion_pipelines (
  pipeline_id, name, description, cadence, cadence_hours, enabled, source_url
) VALUES
  (
    'avalonbay-communities',
    'AvalonBay Communities',
    'Syncs available no-fee NYC apartments and move-in dates daily.',
    'daily',
    24,
    1,
    'https://new.avaloncommunities.com/new-york/new-york-city-apartments/'
  ),
  (
    'rockrose',
    'Rockrose Development',
    'Syncs available no-fee NYC apartments daily.',
    'daily',
    24,
    1,
    'https://rockrose.com/availabilities/'
  ),
  (
    'related-rentals',
    'Related Rentals',
    'Syncs available no-fee NYC apartments and move-in dates daily.',
    'daily',
    24,
    1,
    'https://www.relatedrentals.com/search?city[]=New%20York%20City'
  ),
  (
    'stonehenge-nyc',
    'Stonehenge NYC',
    'Syncs available no-fee NYC apartments daily.',
    'daily',
    24,
    1,
    'https://www.stonehengenyc.com/apartments'
  ),
  (
    'udr',
    'UDR NYC Apartments',
    'Syncs available no-fee NYC floor plans and move-in dates daily.',
    'daily',
    24,
    1,
    'https://www.udr.com/new-york-city-apartments/'
  );
