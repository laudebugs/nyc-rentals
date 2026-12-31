-- Rents, sizes and limits that a re-rental notice states. NULL means the notice does not say.
ALTER TABLE affordable_pathways ADD COLUMN rent_min INTEGER;
ALTER TABLE affordable_pathways ADD COLUMN rent_max INTEGER;
-- Pipe-delimited bedroom counts, such as |0|1|2|, for LIKE '%|1|%' filtering. 0 is a studio.
ALTER TABLE affordable_pathways ADD COLUMN bed_sizes TEXT;
ALTER TABLE affordable_pathways ADD COLUMN min_age INTEGER;
-- What some of the homes are adapted for. `reserved_for` holds it when every home is.
ALTER TABLE affordable_pathways ADD COLUMN adapted_for TEXT;
