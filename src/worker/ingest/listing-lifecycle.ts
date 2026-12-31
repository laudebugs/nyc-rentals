/**
 * Follows each listing on and off the market. The rules are those of the research corpus (SCHEMA3.md):
 * a listing that is missing from a full reading of its site is off the market from that day, and that day never moves.
 * One that comes back starts a new episode, and `listing_episodes` keeps the old one.
 */

/**
 * Marks a listing that is on the site today. One that was active keeps its first day, and any other starts again.
 * For the `DO UPDATE SET` of an upsert into `listings`. SQLite reads the old row on the right of each `=`.
 */
export const MARK_LISTING_SEEN_SQL = `
  first_seen = CASE WHEN listings.status = 'active' THEN listings.first_seen ELSE excluded.first_seen END,
  episode_count = listings.episode_count + (listings.status != 'active'),
  status = 'active',
  off_market_date = NULL,
  last_seen = excluded.last_seen`;

/** Run it before the upsert, which writes over the old episode's days. `keysJson` holds the listings that are there. */
export async function keepEndedEpisodes(db: D1Database, keysJson: string): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO listing_episodes (listing_key, episode_number, first_seen, last_seen, off_market_date)
       SELECT listing_key, episode_count, first_seen, last_seen, off_market_date FROM listings
       WHERE status != 'active' AND listing_key IN (SELECT value FROM json_each(?))`,
    )
    .bind(keysJson)
    .run();
}

/** Only for a site that was read in full, because a listing on an unread page would look gone. */
export async function closeMissingListings(
  db: D1Database,
  platformId: string,
  keysJson: string,
  today: string,
): Promise<void> {
  await db
    .prepare(
      `UPDATE listings SET status = 'off-market', off_market_date = ?
       WHERE platform_id = ? AND status = 'active' AND listing_key NOT IN (SELECT value FROM json_each(?))`,
    )
    .bind(today, platformId, keysJson)
    .run();
}

export async function loadActiveListingKeys(db: D1Database, platformId: string): Promise<Set<string>> {
  const { results } = await db
    .prepare("SELECT listing_key FROM listings WHERE platform_id = ? AND status = 'active'")
    .bind(platformId)
    .all<{ listing_key: string }>();
  return new Set(results.map((row) => row.listing_key));
}

/** A site that suddenly shows less than half of its homes more likely failed than emptied. */
export function assertMostStillListed(platformId: string, foundCount: number, activeCount: number): void {
  if (foundCount < activeCount / 2) {
    throw new Error(`${platformId} shows only ${foundCount} listings, but ${activeCount} were active`);
  }
}
