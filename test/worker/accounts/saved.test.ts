import { describe, expect, it } from "vitest";
import { joinSavedEntries, type SavedBuilding, type SavedEntry } from "../../../src/shared/saved-buildings";
import { useMigratedDb } from "../sqlite-d1";
import { accountEnv, ask, signIn } from "./signed-in";

const PINE = "1000410001";
const GOLD = "3020490002";

const entry = (bbl: string, changedAt: number, details: Partial<SavedBuilding> | null = {}): SavedEntry => ({
  bbl,
  changedAt,
  building: details && {
    bbl,
    address: "66 PINE STREET",
    borough: "Manhattan",
    moveIn: null,
    outreach: "Interested",
    note: "",
    isCompared: false,
    comparedListingKey: null,
    ...details,
  },
});

describe("joinSavedEntries", () => {
  it("keeps the buildings of both, and both of two different notes", () => {
    const account = [entry(PINE, 50, { note: "Ask about the roof", outreach: "Toured" })];
    const browser = [entry(PINE, 0, { note: "Quiet street" }), entry(GOLD, 0)];
    const joined = joinSavedEntries(account, browser, 100);
    expect(joined).toEqual([
      entry(PINE, 100, { note: "Ask about the roof\nQuiet street", outreach: "Toured" }),
      entry(GOLD, 0),
    ]);
    // The answer may get lost, and then the browser asks again.
    expect(joinSavedEntries(joined, browser, 200)).toEqual(joined);
  });

  it("brings back a building that the account once dropped, and ignores what the browser dropped", () => {
    const joined = joinSavedEntries(
      [entry(PINE, 50, null), entry(GOLD, 50)],
      [entry(PINE, 0), entry(GOLD, 60, null)],
      100,
    );
    expect(joined).toEqual([entry(PINE, 100), entry(GOLD, 50)]);
  });
});

describe("POST /api/account/saved", () => {
  const city = useMigratedDb();
  const accounts = useMigratedDb("migrations-accounts");
  const sync = async (cookie: string, entries: unknown, isFirst = false) => {
    const response = await ask(accountEnv(city.d1, accounts.d1), cookie, "POST", "/api/account/saved", {
      entries,
      isFirst,
    });
    return { status: response.status, entries: ((await response.json()) as { entries: SavedEntry[] }).entries };
  };

  it("carries a change and a removal from one device to the other, and the later one wins", async () => {
    const { cookie } = await signIn(accountEnv(city.d1, accounts.d1));
    await sync(cookie, [entry(PINE, 10), entry(GOLD, 10)], true);
    await sync(cookie, [entry(PINE, 30, { note: "Later" }), entry(GOLD, 30, null)]);
    const { entries } = await sync(cookie, [entry(PINE, 20, { note: "Earlier" }), entry(GOLD, 10)]);
    expect(entries).toEqual([entry(PINE, 30, { note: "Later" }), entry(GOLD, 30, null)]);
  });

  it("never lets a clock that runs ahead win for good", async () => {
    const { cookie } = await signIn(accountEnv(city.d1, accounts.d1));
    const { entries } = await sync(cookie, [entry(PINE, Date.now() + 1_000_000_000)]);
    expect(entries[0]?.changedAt).toBeLessThanOrEqual(Date.now());
  });

  it("keeps people apart, and refuses what is not a saved building", async () => {
    const env = accountEnv(city.d1, accounts.d1);
    const [maya, noor] = [await signIn(env), await signIn(env, "noor@example.org")];
    await sync(maya.cookie, [entry(PINE, 10, { note: "Mine" })]);
    expect((await sync(noor.cookie, [])).entries).toEqual([]);
    expect((await sync(noor.cookie, [{ bbl: "../x" }])).status).toBe(400);
    expect((await sync(noor.cookie, "all")).status).toBe(400);
  });
});
