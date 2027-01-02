import { addDays, type Day } from "../../lib/days";
import type { AccountTotals } from "../../shared/account-types";

type TotalName = "emails-sent" | "emails-stopped";

/** Counts one more, with no person attached. */
export async function countOne(accounts: D1Database, name: TotalName, today: Day): Promise<void> {
  await accounts
    .prepare(
      `INSERT INTO daily_totals (day, name, total) VALUES (?, ?, 1)
       ON CONFLICT (day, name) DO UPDATE SET total = total + 1`,
    )
    .bind(today, name)
    .run();
}

export async function readTotals(accounts: D1Database, today: Day): Promise<AccountTotals> {
  const row = await accounts
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM "user") AS people,
         (SELECT COUNT(*) FROM alerts WHERE is_on = 1 AND removed_on IS NULL) AS alerts_on,
         (SELECT SUM(total) FROM daily_totals WHERE name = 'emails-sent' AND day > ?1) AS emails_sent,
         (SELECT SUM(total) FROM daily_totals WHERE name = 'emails-stopped' AND day > ?1) AS emails_stopped`,
    )
    .bind(addDays(today, -7))
    .first<Record<string, number | null>>();
  return {
    people: row?.people ?? 0,
    alertsOn: row?.alerts_on ?? 0,
    emailsSentLastWeek: row?.emails_sent ?? 0,
    emailsStoppedLastWeek: row?.emails_stopped ?? 0,
  };
}
