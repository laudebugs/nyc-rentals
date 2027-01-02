import type { Day } from "../../lib/days";
import { type AccountDetails, type DeviceItem, type EmailFrequency, FREQUENCIES } from "../../shared/account-types";
import { listAlerts } from "./alerts";
import { readSaved } from "./saved";

export interface Person {
  userId: string;
  sessionId: string;
  name: string;
  email: string;
}

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/CrOS/, "Chromebook"],
  [/Macintosh/, "Mac"],
  [/Windows/, "Windows"],
  [/Linux/, "Linux"],
];
/** The order matters: Edge and Opera also say "Chrome", and Chrome also says "Safari". */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(A|iOS)?\//, "Edge"],
  [/OPR\//, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

/** "iPhone, Safari" from what the browser says about itself. */
function deviceName(userAgent: string | null): string {
  const find = (names: typeof SYSTEMS) => names.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];
  return [find(SYSTEMS), find(BROWSERS)].filter(Boolean).join(", ") || "Unknown device";
}

async function listDevices(accounts: D1Database, { userId, sessionId }: Person): Promise<DeviceItem[]> {
  const { results } = await accounts
    .prepare(
      `SELECT "id", "userAgent", "updatedAt" FROM "session"
       WHERE "userId" = ? AND "expiresAt" > ? ORDER BY "id" = ? DESC, "updatedAt" DESC`,
    )
    .bind(userId, new Date().toISOString(), sessionId)
    .all<{ id: string; userAgent: string | null; updatedAt: string }>();
  return results.map(({ id, userAgent, updatedAt }) => ({
    deviceId: id,
    name: deviceName(userAgent),
    isThisOne: id === sessionId,
    lastUsedOn: updatedAt.slice(0, 10),
  }));
}

/** False when the person has no such device, or asks to sign out the one in their hand, which has its own button. */
export async function signOutDevice(accounts: D1Database, person: Person, deviceId: string): Promise<boolean> {
  if (deviceId === person.sessionId) return false;
  const { meta } = await accounts
    .prepare('DELETE FROM "session" WHERE "id" = ? AND "userId" = ?')
    .bind(deviceId, person.userId)
    .run();
  return meta.changes > 0;
}

export async function readAccount(accounts: D1Database, person: Person, today: Day): Promise<AccountDetails> {
  const [settings, alerts, devices] = await Promise.all([
    accounts
      .prepare("SELECT frequency, is_stopped FROM alert_settings WHERE user_id = ?")
      .bind(person.userId)
      .first<{ frequency: EmailFrequency; is_stopped: number }>(),
    listAlerts(accounts, person.userId, today),
    listDevices(accounts, person),
  ]);
  return {
    userId: person.userId,
    name: person.name,
    email: person.email,
    frequency: settings?.frequency ?? "daily",
    areEmailsStopped: settings?.is_stopped === 1,
    alerts,
    devices,
  };
}

/** Everything that the site holds about a person, for them to keep. */
export async function exportAccount(accounts: D1Database, person: Person, today: Day) {
  const { name, email, frequency, areEmailsStopped, alerts, devices } = await readAccount(accounts, person, today);
  const saved = await readSaved(accounts, person.userId);
  const { results: homes } = await accounts
    .prepare(
      `SELECT a.name AS alert, h.title, h.detail, h.href, h.rent, h.news, h.news_on AS newsOn
       FROM alert_homes h JOIN alerts a ON a.alert_id = h.alert_id WHERE a.user_id = ? ORDER BY a.rowid, h.title`,
    )
    .bind(person.userId)
    .all();
  return {
    exportedOn: today,
    name,
    email,
    emails: { frequency, areStopped: areEmailsStopped },
    savedBuildings: saved.flatMap(({ building }) => building ?? []),
    alerts: alerts.map(({ alertId: _, ...alert }) => alert),
    homesFoundByAlerts: homes,
    devices: devices.map(({ name: device, lastUsedOn }) => ({ device, lastUsedOn })),
  };
}

/** Every other table of the person goes with the row in `user`. */
export async function deleteAccount(accounts: D1Database, userId: string): Promise<void> {
  await accounts.prepare('DELETE FROM "user" WHERE "id" = ?').bind(userId).run();
}

export const readFrequency = (value: unknown): EmailFrequency | undefined =>
  FREQUENCIES.find((known) => known === value);

export async function setFrequency(accounts: D1Database, userId: string, frequency: EmailFrequency): Promise<void> {
  await accounts
    .prepare(
      `INSERT INTO alert_settings (user_id, stop_token, frequency) VALUES (?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET frequency = excluded.frequency`,
    )
    .bind(userId, crypto.randomUUID(), frequency)
    .run();
}
