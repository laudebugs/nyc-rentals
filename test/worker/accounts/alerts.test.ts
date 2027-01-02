import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountDetails, AccountResponse } from "../../../src/shared/account-types";
import { runDailyAlerts } from "../../../src/worker/accounts/daily-job";
import type { DigestEmail } from "../../../src/worker/accounts/digest";
import { type AccountRouteEnv, handleAccountRoute } from "../../../src/worker/accounts/route";
import { useMigratedDb } from "../sqlite-d1";
import { accountEnv, ask, signIn } from "./signed-in";

const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const dayAfter = (count: number) => new Date(Date.parse(TODAY) + count * 86_400_000).toISOString().slice(0, 10);
const daysToMonday = (8 - new Date(`${TODAY}T00:00:00Z`).getUTCDay()) % 7 || 7;
const PINE = "1000410001";
const BROOKLYN_1BED = {
  kind: "search",
  name: "1 bed in Brooklyn",
  query: "borough=Brooklyn&beds=1&maxRent=3000",
  page: "/?borough=Brooklyn&beds=1&maxRent=3000",
  tellsDrops: true,
};

describe("alerts", () => {
  const city = useMigratedDb();
  const accounts = useMigratedDb("migrations-accounts");
  const env = (): AccountRouteEnv => accountEnv(city.d1, accounts.d1);
  const send = vi.fn<(email: DigestEmail & { to: string }) => Promise<{ messageId: string }>>();
  let cookie = "";

  const list = (key: string, rent: number, { borough = "Brooklyn", bbl = "3000000001", firstSeen = TODAY } = {}) => {
    city.db
      .prepare(
        "INSERT OR IGNORE INTO buildings (bbl, borough, address, units_res, retrieved_on) VALUES (?, ?, ?, 10, ?)",
      )
      .run(bbl, borough, `${bbl.slice(-2)} COURT STREET`, TODAY);
    city.db
      .prepare(
        `INSERT OR REPLACE INTO listings (listing_key, platform_id, listing_url, bbl, borough, rent, beds, available_immediate, first_seen, last_seen)
         VALUES (?, 'test', 'https://example.org', ?, ?, ?, 1, 1, ?, ?)`,
      )
      .run(key, bbl, borough, rent, firstSeen, TODAY);
  };
  const account = async (response: Promise<Response>): Promise<AccountDetails> => {
    const body = (await (await response).json()) as AccountResponse;
    if (body.state !== "signed-in") throw new Error(JSON.stringify(body));
    return body.account;
  };
  const call = (method: string, path: string, body?: unknown) =>
    ask(env(), cookie, method, `/api/account${path}`, body);
  const runJob = (today: string) =>
    runDailyAlerts({
      db: city.d1,
      accounts: accounts.d1,
      mailer: { send: { send } as unknown as SendEmail, from: "alerts@example.org" },
      today,
    });

  beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockReset().mockResolvedValue({ messageId: "1" });
    cookie = (await signIn(env())).cookie;
    list("old", 2900);
  });

  it("emails only what is new, once, with a lower rent and a way to stop", async () => {
    const made = await account(call("POST", "/alerts", BROOKLYN_1BED));
    expect(made.alerts).toMatchObject([{ name: "1 bed in Brooklyn", isOn: true, matchCount: 1, newCount: 0 }]);
    await runJob(dayAfter(1));
    expect(send).not.toHaveBeenCalled();

    list("old", 2700);
    list("new", 2500);
    list("too-dear", 3500);
    list("elsewhere", 2000, { borough: "Queens", bbl: "4000000002" });
    await runJob(dayAfter(2));
    await runJob(dayAfter(2));
    expect(send).toHaveBeenCalledTimes(1);
    const email = send.mock.calls[0]?.[0];
    expect(email).toMatchObject({ to: "maya@example.org", subject: "1 new home and 1 lower rent" });
    expect(email?.text).toContain("Rent was $2,900");
    expect(email?.html).not.toContain("$3,500");
    expect(email?.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    await runJob(dayAfter(3));
    expect(send).toHaveBeenCalledTimes(1);

    const stopAddress = /<(.+)>/.exec(email?.headers["List-Unsubscribe"] ?? "")?.[1] ?? "";
    // A mail scanner follows the link, and must not stop anything.
    await handleAccountRoute(new Request(stopAddress), env());
    expect((await account(call("GET", ""))).areEmailsStopped).toBe(false);
    const changed = await handleAccountRoute(new Request(`${stopAddress}0`, { method: "POST" }), env());
    expect(changed.status).toBe(404);
    expect((await handleAccountRoute(new Request(stopAddress, { method: "POST" }), env())).status).toBe(200);
    expect((await account(call("GET", ""))).areEmailsStopped).toBe(true);
    list("newer", 2400);
    await runJob(dayAfter(4));
    expect(send).toHaveBeenCalledTimes(1);
    // The news that came in the meantime is old once the emails start again.
    await call("PATCH", "/emails", { areStopped: false });
    await runJob(dayAfter(5));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed email, and gives up on a mailbox that refuses", async () => {
    await call("POST", "/alerts", BROOKLYN_1BED);
    list("new", 2500);
    send.mockRejectedValueOnce(Object.assign(new Error("busy"), { code: "E_RATE_LIMIT_EXCEEDED" }));
    await runJob(dayAfter(1));
    await runJob(dayAfter(1));
    expect(send).toHaveBeenCalledTimes(2);
    list("newer", 2400);
    send.mockRejectedValueOnce(Object.assign(new Error("gone"), { code: "E_RECIPIENT_SUPPRESSED" }));
    await runJob(dayAfter(2));
    expect((await account(call("GET", ""))).areEmailsStopped).toBe(true);
  });

  it("holds the news of a week until Monday", async () => {
    await call("POST", "/alerts", BROOKLYN_1BED);
    await call("PATCH", "/emails", { frequency: "weekly" });
    list("new", 2500);
    for (let day = 1; day < daysToMonday; day += 1) await runJob(dayAfter(day));
    expect(send).not.toHaveBeenCalled();
    await runJob(dayAfter(daysToMonday));
    expect(send.mock.calls[0]?.[0].subject).toBe("1 new home");
  });

  it("stays quiet when a source failed, and when its homes come back", async () => {
    await call("POST", "/alerts", BROOKLYN_1BED);
    city.db.exec("UPDATE listings SET status = 'inactive'");
    await runJob(dayAfter(1));
    city.db.exec("UPDATE listings SET status = 'active'");
    await runJob(dayAfter(2));
    expect(send).not.toHaveBeenCalled();
  });

  it("watches saved buildings, but not for the homes that were there when a building was saved", async () => {
    await call("POST", "/alerts", { kind: "saved", name: "Saved", query: "", page: "/saved", tellsDrops: true });
    await runJob(dayAfter(1));
    list("seen", 4000, { bbl: PINE, borough: "Manhattan" });
    const building = { bbl: PINE, address: "66 PINE STREET", borough: "Manhattan" };
    await call("POST", "/saved", { entries: [{ bbl: PINE, changedAt: 1, building }], isFirst: true });
    await runJob(dayAfter(2));
    expect(send).not.toHaveBeenCalled();
    list("fresh", 4100, { bbl: PINE, borough: "Manhattan", firstSeen: dayAfter(3) });
    await runJob(dayAfter(3));
    expect(send.mock.calls[0]?.[0].subject).toBe("1 new home");
  });

  it("keeps alerts private, brings a removed one back, and refuses one without a limit", async () => {
    const [alert] = (await account(call("POST", "/alerts", BROOKLYN_1BED))).alerts;
    const path = `/api/account/alerts/${alert?.alertId}`;
    const noor = await signIn(env(), "noor@example.org");
    expect((await ask(env(), noor.cookie, "PATCH", path, { isOn: false })).status).toBe(404);
    expect((await ask(env(), noor.cookie, "PATCH", path, { isRemoved: true })).status).toBe(404);
    expect((await account(ask(env(), cookie, "PATCH", path, { isRemoved: true }))).alerts).toEqual([]);
    expect((await account(ask(env(), cookie, "PATCH", path, { isRemoved: false }))).alerts).toHaveLength(1);
    for (const broken of [
      { page: "//evil.example" },
      { page: "https://evil.example" },
      { name: " " },
      { query: "beds=x" },
    ]) {
      expect((await call("POST", "/alerts", { ...BROOKLYN_1BED, ...broken })).status).toBe(400);
    }
    for (let index = 0; index < 501; index += 1) list(`many-${index}`, 2000);
    expect((await call("POST", "/alerts", BROOKLYN_1BED)).status).toBe(400);
    const preview = await ask(
      env(),
      "",
      "GET",
      `/api/account/preview?kind=search&query=${encodeURIComponent("beds=1")}`,
    );
    expect(await preview.json()).toEqual({ matchCount: 500, isTooWide: true });
  });

  it("hands over everything it holds, and deletes all of it", async () => {
    await call("POST", "/alerts", BROOKLYN_1BED);
    await call("POST", "/saved", {
      entries: [{ bbl: PINE, changedAt: 1, building: { bbl: PINE, address: "x", borough: "y" } }],
    });
    const data = (await (await call("GET", "/data")).json()) as Record<string, unknown>;
    expect(data).toMatchObject({
      email: "maya@example.org",
      savedBuildings: [{ bbl: PINE }],
      alerts: [{ kind: "search" }],
    });
    expect((await call("DELETE", "")).status).toBe(200);
    for (const table of ["user", "session", "account", "saved_buildings", "alert_settings", "alerts", "alert_homes"]) {
      expect(accounts.db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get()).toEqual({ count: 0 });
    }
  });
});
