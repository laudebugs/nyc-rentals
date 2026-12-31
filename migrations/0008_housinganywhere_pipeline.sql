-- Register HousingAnywhere NYC as a daily Cloudflare Cron ingestion pipeline.

INSERT OR IGNORE INTO ingestion_pipelines (
  pipeline_id, name, description, cadence, cadence_hours, enabled, source_url
) VALUES (
  'housinganywhere-nyc',
  'HousingAnywhere NYC Rentals',
  'Daily Typesense sync of HousingAnywhere NYC apartments, studios, and rooms with forward-dated move-in availability and USD pricing.',
  'daily',
  24,
  1,
  'https://housinganywhere.com/s/New-York--United-States'
);
