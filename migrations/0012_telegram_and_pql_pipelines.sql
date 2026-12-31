-- Register three public Telegram channels and HPD's two official firm lists as Cloudflare Cron pipelines.

INSERT OR IGNORE INTO ingestion_pipelines (
  pipeline_id, name, description, cadence, cadence_hours, enabled, source_url
) VALUES
  (
    'telegram-rerentalalert',
    'ReRentalAlert (Telegram)',
    'Syncs income-restricted re-rental alerts from the public channel daily.',
    'daily',
    24,
    1,
    'https://t.me/s/rerentalalert'
  ),
  (
    'telegram-brokeririna',
    'BrokerIrina (Telegram)',
    'Syncs a Brooklyn broker''s apartment posts from the public channel daily.',
    'daily',
    24,
    1,
    'https://t.me/s/brokeririna'
  ),
  (
    'telegram-aptforrentny',
    'aptforrentNY (Telegram)',
    'Syncs apartment posts from the public channel daily.',
    'daily',
    24,
    1,
    'https://t.me/s/aptforrentNY'
  ),
  (
    'hpd-official-lists',
    'HPD Mitchell-Lama Managers and Marketing Agents',
    'Syncs the contacts that HPD publishes for qualified firms monthly.',
    'monthly',
    720,
    1,
    'https://www.nyc.gov/site/hpd/services-and-information/marketing-agent-pql.page'
  );
