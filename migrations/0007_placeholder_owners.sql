-- City records write these two names when no owner is known. The first import counted each as one large landlord.
-- The importer now skips them, but it only adds and replaces rows, so the old ones are removed here.
UPDATE buildings SET owner_tier = 'unknown'
WHERE bbl IN (
  SELECT bbl FROM building_entities
  WHERE entity_id IN ('owner:UNAVAILABLE OWNER', 'owner:NAME NOT ON FILE')
);

DELETE FROM building_entities WHERE entity_id IN ('owner:UNAVAILABLE OWNER', 'owner:NAME NOT ON FILE');
DELETE FROM entities WHERE entity_id IN ('owner:UNAVAILABLE OWNER', 'owner:NAME NOT ON FILE');
