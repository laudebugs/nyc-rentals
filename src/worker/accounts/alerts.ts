import { addDays, type Day } from "../../lib/days";
import {
  ALERT_KINDS,
  type AlertItem,
  type AlertKind,
  LONGEST_ALERT_NAME,
  MOST_ALERT_HOMES,
  MOST_ALERTS,
  type NewAlert,
} from "../../shared/account-types";
import { isRecord } from "../../shared/saved-buildings";
import { type FoundHome, findAlertHomes } from "./alert-homes";
import { readSaved } from "./saved";

/** The public data, and the accounts beside it. */
export interface Databases {
  db: D1Database;
  accounts: D1Database;
}

export interface StoredAlert extends NewAlert {
  alertId: string;
  userId: string;
  lastCheckedOn: Day | null;
}

const LONGEST_ADDRESS = 1000;

const mapAlertRow = (row: Record<string, unknown>): StoredAlert => ({
  alertId: String(row.alert_id),
  userId: String(row.user_id),
  kind: String(row.kind) as AlertKind,
  name: String(row.name),
  query: String(row.query),
  page: String(row.page),
  tellsDrops: row.tells_drops === 1,
  lastCheckedOn: row.last_checked_on === null ? null : String(row.last_checked_on),
});

/** Reads an alert that the app sent. Only a page of this app may stand in an email, so `page` starts with one slash. */
export function readNewAlert(value: unknown): NewAlert | null {
  if (!isRecord(value)) return null;
  const { name, query, page, tellsDrops } = value;
  const kind = ALERT_KINDS.find((known) => known === value.kind);
  if (!kind || typeof name !== "string" || typeof query !== "string" || typeof page !== "string") return null;
  const isOwnPage = /^\/(?![/\\])/.test(page);
  if (!name.trim() || !isOwnPage || page.length > LONGEST_ADDRESS || query.length > LONGEST_ADDRESS) return null;
  return {
    kind,
    name: name.trim().replaceAll(/\s+/g, " ").slice(0, LONGEST_ALERT_NAME),
    query,
    page,
    tellsDrops: tellsDrops !== false,
  };
}

async function savedBblsOf(accounts: D1Database, userId: string): Promise<string[]> {
  return (await readSaved(accounts, userId)).flatMap(({ bbl, building }) => (building ? bbl : []));
}

interface KnownHome {
  home_key: string;
  rent: number | null;
}

interface HomeToWrite extends FoundHome {
  previousRent: number | null;
  news: "new" | "drop" | null;
}

/** What is new about the homes of today, next to those that the alert knew. */
function compareHomes(known: readonly KnownHome[], found: readonly FoundHome[], tellsDrops: boolean): HomeToWrite[] {
  const rents = new Map(known.map(({ home_key, rent }) => [home_key, rent]));
  return found.map((home) => {
    const lastRent = rents.get(home.key);
    if (lastRent === undefined) return { ...home, previousRent: null, news: "new" };
    const isDrop = tellsDrops && lastRent !== null && home.rent !== null && home.rent < lastRent;
    return { ...home, previousRent: isDrop ? lastRent : null, news: isDrop ? "drop" : null };
  });
}

/**
 * Looks for the homes of one alert and notes what is new. `isStart` takes in every home without calling it news, for an
 * alert that was just made or turned on again.
 */
export async function checkAlert({ db, accounts }: Databases, alert: StoredAlert, today: Day, isStart = false) {
  const savedBbls = alert.kind === "saved" ? await savedBblsOf(accounts, alert.userId) : [];
  const found = await findAlertHomes(db, alert, savedBbls, today);
  if (!found.ok) throw new Error(`The filters of alert ${alert.alertId} no longer work: ${found.error}`);
  const known = await accounts
    .prepare("SELECT home_key, rent FROM alert_homes WHERE alert_id = ?")
    .bind(alert.alertId)
    .all<KnownHome>();
  const homes = compareHomes(known.results, found.homes, alert.tellsDrops);
  // Someone who saves a building today has seen the homes that it offers today.
  const wasSeenBefore = ({ firstSeen }: FoundHome) =>
    alert.kind === "saved" &&
    firstSeen !== undefined &&
    alert.lastCheckedOn !== null &&
    firstSeen <= alert.lastCheckedOn;
  const toWrite = homes.map((home) =>
    isStart || (home.news === "new" && wasSeenBefore(home)) ? { ...home, previousRent: null, news: null } : home,
  );
  await accounts
    .prepare(
      `INSERT INTO alert_homes (alert_id, home_key, title, detail, href, rent, previous_rent, news, news_on, last_matched_on)
       SELECT ?1, value ->> 'key', value ->> 'title', value ->> 'detail', value ->> 'href', value ->> 'rent',
         value ->> 'previousRent', value ->> 'news', iif(value ->> 'news' IS NULL, NULL, ?2), ?2
       FROM json_each(?3) WHERE true
       ON CONFLICT (alert_id, home_key) DO UPDATE SET
         title = excluded.title, detail = excluded.detail, href = excluded.href, rent = excluded.rent,
         last_matched_on = excluded.last_matched_on,
         -- Without fresh news the last news stays, because a weekly email may not have told it yet. A home that is still
         -- new to the person stays new when its rent drops.
         previous_rent = iif(excluded.news IS NULL OR (news = 'new' AND told_on IS NULL), previous_rent, excluded.previous_rent),
         news_on = coalesce(excluded.news_on, news_on),
         told_on = iif(excluded.news IS NULL, told_on, NULL),
         news = iif(excluded.news IS NULL OR (news = 'new' AND told_on IS NULL), news, excluded.news)`,
    )
    .bind(alert.alertId, today, JSON.stringify(toWrite))
    .run();
  await accounts.prepare("UPDATE alerts SET last_checked_on = ? WHERE alert_id = ?").bind(today, alert.alertId).run();
  if (isStart) await markTold(accounts, [alert.alertId], today);
}

/** Closes the news of these alerts, so no later email tells it again. */
export async function markTold(accounts: D1Database, alertIds: readonly string[], today: Day): Promise<void> {
  await accounts
    .prepare(
      `UPDATE alert_homes SET told_on = ?
       WHERE told_on IS NULL AND news IS NOT NULL AND alert_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(today, JSON.stringify(alertIds))
    .run();
}

const readAlert = async (accounts: D1Database, userId: string, alertId: string): Promise<StoredAlert | null> => {
  const row = await accounts
    .prepare("SELECT * FROM alerts WHERE alert_id = ? AND user_id = ?")
    .bind(alertId, userId)
    .first<Record<string, unknown>>();
  return row && mapAlertRow(row);
};

export async function addAlert(
  databases: Databases,
  userId: string,
  newAlert: NewAlert,
  today: Day,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { accounts } = databases;
  const counted = await accounts
    .prepare("SELECT COUNT(*) AS count FROM alerts WHERE user_id = ? AND removed_on IS NULL")
    .bind(userId)
    .first<{ count: number }>();
  if ((counted?.count ?? 0) >= MOST_ALERTS) {
    return { ok: false, error: `You have ${MOST_ALERTS} alerts, which is the most. Remove one first.` };
  }
  const savedBbls = newAlert.kind === "saved" ? await savedBblsOf(accounts, userId) : [];
  const found = await findAlertHomes(databases.db, newAlert, savedBbls, today);
  if (!found.ok) return found;
  if (found.homes.length > MOST_ALERT_HOMES) {
    return { ok: false, error: `More than ${MOST_ALERT_HOMES} homes match. Add a filter first.` };
  }
  const alert: StoredAlert = { ...newAlert, userId, alertId: crypto.randomUUID(), lastCheckedOn: null };
  await accounts.batch([
    accounts
      .prepare("INSERT INTO alert_settings (user_id, stop_token) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING")
      .bind(userId, crypto.randomUUID()),
    accounts
      .prepare(
        `INSERT INTO alerts (alert_id, user_id, kind, name, query, page, tells_drops, created_on)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(alert.alertId, userId, alert.kind, alert.name, alert.query, alert.page, alert.tellsDrops ? 1 : 0, today),
  ]);
  await checkAlert(databases, alert, today, true);
  return { ok: true };
}

/** Turns an alert on or off. False when this person has no such alert. */
export async function switchAlert(
  databases: Databases,
  userId: string,
  alertId: string,
  isOn: boolean,
  today: Day,
): Promise<boolean> {
  const alert = await readAlert(databases.accounts, userId, alertId);
  if (!alert) return false;
  // What came while it was off is old by now.
  if (isOn) await checkAlert(databases, alert, today, true);
  await databases.accounts
    .prepare("UPDATE alerts SET is_on = ? WHERE alert_id = ?")
    .bind(isOn ? 1 : 0, alertId)
    .run();
  return true;
}

/** Removes an alert, or brings it back. False when this person has no such alert. */
export async function setAlertRemoved(
  accounts: D1Database,
  userId: string,
  alertId: string,
  removedOn: Day | null,
): Promise<boolean> {
  const { meta } = await accounts
    .prepare("UPDATE alerts SET removed_on = ? WHERE alert_id = ? AND user_id = ?")
    .bind(removedOn, alertId, userId)
    .run();
  return meta.changes > 0;
}

const DAYS_COUNTED = 7;

export async function listAlerts(accounts: D1Database, userId: string, today: Day): Promise<AlertItem[]> {
  const { results } = await accounts
    .prepare(
      `SELECT a.*,
         SUM(h.news = 'new' AND h.news_on > ?1) AS new_count,
         SUM(h.news = 'drop' AND h.news_on > ?1) AS drop_count,
         SUM(h.last_matched_on = a.last_checked_on) AS match_count,
         MAX(h.news_on) AS last_news_on
       FROM alerts a LEFT JOIN alert_homes h ON h.alert_id = a.alert_id
       WHERE a.user_id = ?2 AND a.removed_on IS NULL
       GROUP BY a.alert_id ORDER BY a.rowid`,
    )
    .bind(addDays(today, -DAYS_COUNTED), userId)
    .all<Record<string, unknown>>();
  return results.map((row) => ({
    ...mapAlertRow(row),
    isOn: row.is_on === 1,
    newCount: Number(row.new_count ?? 0),
    dropCount: Number(row.drop_count ?? 0),
    matchCount: Number(row.match_count ?? 0),
    lastNewsOn: row.last_news_on === null ? null : String(row.last_news_on),
  }));
}

/** The alerts that the daily job follows for one person. */
export async function alertsInUse(accounts: D1Database, userId: string): Promise<StoredAlert[]> {
  const { results } = await accounts
    .prepare("SELECT * FROM alerts WHERE user_id = ? AND is_on = 1 AND removed_on IS NULL ORDER BY rowid")
    .bind(userId)
    .all<Record<string, unknown>>();
  return results.map(mapAlertRow);
}
