-- Register three public Telegram channels and the HPD firm lists as Cloudflare Cron pipelines.

INSERT OR IGNORE INTO ingestion_pipelines (
  pipeline_id, name, description, cadence, cadence_hours, enabled, source_url
) VALUES
  (
    'telegram-rerentalalert',
    'ReRentalAlert (Telegram)',
    'Every day, syncs income-restricted re-rental alerts from the public channel.',
    'daily',
    24,
    1,
    'https://t.me/s/rerentalalert'
  ),
  (
    'telegram-brokeririna',
    'BrokerIrina (Telegram)',
    'Every day, syncs a Brooklyn broker''s apartment posts from the public channel.',
    'daily',
    24,
    1,
    'https://t.me/s/brokeririna'
  ),
  (
    'telegram-aptforrentny',
    'aptforrentNY (Telegram)',
    'Every day, syncs a bilingual Brooklyn broker channel''s apartment posts.',
    'daily',
    24,
    1,
    'https://t.me/s/aptforrentNY'
  ),
  (
    'hpd-official-lists',
    'HPD Firm Lists (Mitchell-Lama and Marketing Agent PQL)',
    'Every month, syncs the firm contacts on HPD''s Mitchell-Lama manager list and Marketing Agent Pre-Qualified List.',
    'monthly',
    720,
    1,
    'https://www.nyc.gov/site/hpd/services-and-information/marketing-agent-pql.page'
  );
