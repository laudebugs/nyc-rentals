import { getMigrations } from "better-auth/db/migration";
import { describe, expect, it } from "vitest";
import type { AccountResponse } from "../../../src/shared/account-types";
import { createAuth } from "../../../src/worker/accounts/auth";
import { handleAccountRoute } from "../../../src/worker/accounts/route";
import { useMigratedDb } from "../sqlite-d1";
import { accountEnv, ask, SITE, signIn } from "./signed-in";

const read = async (response: Response) => (await response.json()) as AccountResponse;

describe("sign-in", () => {
  const city = useMigratedDb();
  const accounts = useMigratedDb("migrations-accounts");
  const env = () => accountEnv(city.d1, accounts.d1);

  it("has every table and column that the library expects", async () => {
    const keys = { db: accounts.d1, googleClientId: "id", googleClientSecret: "secret", secret: "x".repeat(40) };
    const { toBeCreated, toBeAdded } = await getMigrations(createAuth(keys, new Request(SITE)).options);
    expect([...toBeCreated, ...toBeAdded]).toEqual([]);
  });

  it("signs a person in through Google and asks for a name and an email address only", async () => {
    const { cookie, googleAddress, landsOn } = await signIn(env());
    expect(googleAddress.origin).toBe("https://accounts.google.com");
    expect(googleAddress.searchParams.get("redirect_uri")).toBe(`${SITE}/api/auth/callback/google`);
    expect(googleAddress.searchParams.get("scope")?.split(" ").sort()).toEqual(["email", "openid", "profile"]);
    expect(landsOn).toBe("/account");
    const response = await ask(env(), cookie, "GET", "/api/account");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await read(response)).toMatchObject({
      state: "signed-in",
      canEmail: false,
      account: {
        name: "Maya Ortiz",
        email: "maya@example.org",
        devices: [{ name: "iPhone, Safari", isThisOne: true }],
      },
    });
  });

  it("keeps no key to the Google account, no picture and no network address", async () => {
    await signIn(env());
    expect(accounts.db.prepare('SELECT "accessToken", "refreshToken", "idToken" FROM "account"').all()).toEqual([
      { accessToken: null, refreshToken: null, idToken: null },
    ]);
    expect(accounts.db.prepare('SELECT "image" FROM "user"').get()).toEqual({ image: null });
    expect(accounts.db.prepare('SELECT "ipAddress" FROM "session"').get()?.ipAddress || null).toBeNull();
  });

  it("gives a second device the same account, and lets one sign out the other", async () => {
    const phone = await signIn(env());
    const mac = await signIn(env(), "maya@example.org", "Macintosh Chrome/1 Safari/1");
    const seen = await read(await ask(env(), phone.cookie, "GET", "/api/account"));
    if (seen.state !== "signed-in") throw new Error("not signed in");
    const other = seen.account.devices.find(({ isThisOne }) => !isThisOne);
    expect(other?.name).toBe("Mac, Chrome");
    await ask(env(), phone.cookie, "DELETE", `/api/account/devices/${other?.deviceId}`);
    expect(await read(await ask(env(), mac.cookie, "GET", "/api/account"))).toEqual({ state: "signed-out" });
    expect(await read(await ask(env(), phone.cookie, "GET", "/api/account"))).toMatchObject({ state: "signed-in" });
  });

  it("is closed without its keys, and says so", async () => {
    const closed = { DB: city.d1, ACCOUNTS_DB: accounts.d1 };
    expect(await read(await ask(closed, "", "GET", "/api/account"))).toEqual({ state: "closed" });
    expect((await ask(closed, "", "POST", "/api/auth/sign-in/social", {})).status).toBe(404);
  });

  it("refuses a change from another site, and every part of the library that the app does not use", async () => {
    const { cookie } = await signIn(env());
    const foreign = new Request(`${SITE}/api/account`, {
      method: "DELETE",
      headers: { cookie, origin: "https://evil.example", "sec-fetch-site": "cross-site" },
    });
    expect((await handleAccountRoute(foreign, env())).status).toBe(403);
    expect((await ask(env(), cookie, "POST", "/api/auth/update-user", { name: "x" })).status).toBe(404);
    expect((await ask(env(), cookie, "GET", "/api/auth/list-sessions")).status).toBe(404);
    expect((await ask(env(), "", "GET", "/api/account/data")).status).toBe(401);
  });
});
