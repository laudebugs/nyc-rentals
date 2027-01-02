-- Each kind of home in a re-rental notice, as the JSON of `AffordableHome[]`. NULL means that nobody has read it yet.
ALTER TABLE affordable_pathways ADD COLUMN homes_json TEXT;
ALTER TABLE affordable_pathways ADD COLUMN lottery_start_date TEXT;
-- The borough's code and the board's number, such as 208 for board 8 of the Bronx.
ALTER TABLE affordable_pathways ADD COLUMN community_board TEXT;
-- The JSON of `LotteryShares`.
ALTER TABLE affordable_pathways ADD COLUMN lottery_shares_json TEXT;
-- The point that the city gives a lottery. The point of a matched building comes before it.
ALTER TABLE affordable_pathways ADD COLUMN source_latitude REAL;
ALTER TABLE affordable_pathways ADD COLUMN source_longitude REAL;
