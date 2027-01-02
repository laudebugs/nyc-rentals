import { addDays, type Day } from "../../lib/days";
import type { EmailFrequency } from "../../shared/account-types";
import { SITE_NAME } from "../../shared/site";
import { alertsInUse, checkAlert, type Databases, markTold, type StoredAlert } from "./alerts";
import { type AlertNews, type NewsHome, writeDigest } from "./digest";
import type { Mailer } from "./env";
import { countOne } from "./totals";

/** One run takes this many people. The cron starts it several times each morning, and each run goes on where the last one ended. */
const PEOPLE_PER_RUN = 50;
/** A home that left the market and comes back within this time is not new. */
const DAYS_REMEMBERED = 60;
/** The mailbox will refuse the next email too. */
const LASTING_REFUSALS = new Set(["E_RECIPIENT_SUPPRESSED", "E_RECIPIENT_NOT_ALLOWED"]);

interface Settings {
  user_id: string;
  email: string;
  frequency: EmailFrequency;
  stop_token: string;
  last_sent_on: Day | null;
}

interface DailyJob extends Databases {
  /** Null while emails are off. The alerts still collect news for the account page. */
  mailer: Mailer | null;
  today: Day;
}

const isMonday = (day: Day) => new Date(`${day}T00:00:00Z`).getUTCDay() === 1;

/** Looks for new homes for everyone who was not looked for today, then emails those who have news. */
export async function runDailyAlerts(job: DailyJob): Promise<void> {
  await checkEveryone(job);
  if (job.mailer) await emailEveryone(job, job.mailer);
  await forgetOldRows(job.accounts, job.today);
}

async function checkEveryone({ db, accounts, today }: DailyJob) {
  const { results } = await accounts
    .prepare(
      `SELECT user_id FROM alert_settings
       WHERE (last_checked_on IS NULL OR last_checked_on < ?)
         AND user_id IN (SELECT user_id FROM alerts WHERE is_on = 1 AND removed_on IS NULL)
       ORDER BY last_checked_on, user_id LIMIT ?`,
    )
    .bind(today, PEOPLE_PER_RUN)
    .all<{ user_id: string }>();
  for (const { user_id } of results) {
    for (const alert of await alertsInUse(accounts, user_id)) {
      // One broken alert must not keep the others from their news.
      await checkAlert({ db, accounts }, alert, today).catch((error: unknown) =>
        console.error(`Could not check alert ${alert.alertId}`, error),
      );
    }
    await accounts
      .prepare("UPDATE alert_settings SET last_checked_on = ? WHERE user_id = ?")
      .bind(today, user_id)
      .run();
  }
}

async function emailEveryone(job: DailyJob, mailer: Mailer) {
  const { accounts, today } = job;
  const { results } = await accounts
    .prepare(
      `SELECT s.user_id, u."email" AS email, s.frequency, s.stop_token, s.last_sent_on
       FROM alert_settings s JOIN "user" u ON u."id" = s.user_id
       WHERE s.is_stopped = 0 AND s.last_checked_on = ?1 AND (s.last_sent_on IS NULL OR s.last_sent_on < ?1)
         AND (s.frequency = 'daily' OR ?2)
       ORDER BY s.user_id LIMIT ?3`,
    )
    .bind(today, isMonday(today) ? 1 : 0, PEOPLE_PER_RUN)
    .all<Settings>();
  for (const settings of results) {
    await emailPerson(job, mailer, settings).catch((error: unknown) =>
      console.error(`Could not email person ${settings.user_id}`, error),
    );
  }
}

/** `last_sent_on` is written before the email goes out, so two runs at once cannot both send it. */
async function emailPerson({ accounts, today }: DailyJob, mailer: Mailer, settings: Settings) {
  const { user_id, email, frequency, stop_token, last_sent_on } = settings;
  const { meta } = await accounts
    .prepare(
      "UPDATE alert_settings SET last_sent_on = ?1 WHERE user_id = ?2 AND (last_sent_on IS NULL OR last_sent_on < ?1)",
    )
    .bind(today, user_id)
    .run();
  if (meta.changes === 0) return;
  const alerts = await alertsInUse(accounts, user_id);
  const digest = writeDigest(await readNews(accounts, alerts), { frequency, stopToken: stop_token });
  if (!digest) return;
  try {
    await mailer.send.send({ to: email, from: { email: mailer.from, name: SITE_NAME }, ...digest });
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "";
    if (LASTING_REFUSALS.has(code)) {
      await accounts.prepare("UPDATE alert_settings SET is_stopped = 1 WHERE user_id = ?").bind(user_id).run();
    } else {
      // The next run tries again.
      await accounts
        .prepare("UPDATE alert_settings SET last_sent_on = ? WHERE user_id = ?")
        .bind(last_sent_on, user_id)
        .run();
    }
    throw error;
  }
  await markTold(
    accounts,
    alerts.map(({ alertId }) => alertId),
    today,
  );
  await countOne(accounts, "emails-sent", today);
}

/** The news that the person was not told yet, as far as the homes are still there. */
async function readNews(accounts: D1Database, alerts: readonly StoredAlert[]): Promise<AlertNews[]> {
  const { results } = await accounts
    .prepare(
      `SELECT h.alert_id, h.home_key AS key, h.title, h.detail, h.href, h.rent, h.previous_rent AS previousRent, h.news
       FROM alert_homes h JOIN alerts a ON a.alert_id = h.alert_id
       WHERE h.alert_id IN (SELECT value FROM json_each(?)) AND h.news IS NOT NULL AND h.told_on IS NULL
         AND h.last_matched_on = a.last_checked_on AND (h.news = 'new' OR h.rent < h.previous_rent)
       ORDER BY h.news = 'drop', h.rent IS NULL, h.rent`,
    )
    .bind(JSON.stringify(alerts.map(({ alertId }) => alertId)))
    .all<NewsHome & { alert_id: string }>();
  return alerts.map(({ alertId, name, page }) => ({
    name,
    page,
    homes: results.filter(({ alert_id }) => alert_id === alertId),
  }));
}

async function forgetOldRows(accounts: D1Database, today: Day) {
  const now = new Date();
  await accounts.batch([
    accounts.prepare("DELETE FROM alerts WHERE removed_on < ?").bind(today),
    accounts
      .prepare(
        // An alert that is off keeps its homes until it is turned on again, which takes in the homes of that day.
        "DELETE FROM alert_homes WHERE last_matched_on < ?",
      )
      .bind(addDays(today, -DAYS_REMEMBERED)),
    accounts.prepare('DELETE FROM "session" WHERE "expiresAt" < ?').bind(now.toISOString()),
    accounts.prepare('DELETE FROM "verification" WHERE "expiresAt" < ?').bind(now.toISOString()),
  ]);
}
