-- The pipeline no longer works in batches: each run covers every building. /admin shows this text.
UPDATE ingestion_pipelines
SET description = 'Daily refresh of open HPD violations, 12-month heat complaints and bedbug reports for every building, and of the violation rate of each managing agent.'
WHERE pipeline_id = 'hpd-building-record';
