import { vi } from "vitest";
import { type AccountRouteEnv, handleAccountRoute } from "../../../src/worker/accounts/route";

export const SITE = "https://nyc-rentals.laudebugs.me";
const KEYS = {
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  BETTER_AUTH_SECRET: "a-secret-of-enough-letters-for-a-test",
};

export const accountEnv = (db: D1Database, accounts: D1Database): AccountRouteEnv => ({
  DB: db,
  ACCOUNTS_DB: accounts,
  ...KEYS,
});

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** What Google's server answers once a person agreed. */
function googleTokens(email: string) {
  const claims = {
    iss: "https://accounts.google.com",
    aud: KEYS.GOOGLE_CLIENT_ID,
    sub: `google-${email}`,
    email,
    email_verified: true,
    name: "Maya Ortiz",
    picture: "https://example.org/maya.png",
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  return {
    access_token: "google-access-key",
    refresh_token: "google-refresh-key",
    expires_in: 3600,
    token_type: "Bearer",
    id_token: `${encode({ alg: "RS256", kid: "1" })}.${encode(claims)}.signature`,
  };
}

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

/** Goes through the whole Google sign-in, and gives back the cookie of the session. */
export async function signIn(env: AccountRouteEnv, email = "maya@example.org", userAgent = "iPhone Safari/") {
  const start = await handleAccountRoute(
    new Request(`${SITE}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: SITE },
      body: JSON.stringify({ provider: "google", callbackURL: "/account" }),
    }),
    env,
  );
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state") ?? "";
  const google = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(googleTokens(email)));
  const back = await handleAccountRoute(
    new Request(`${SITE}/api/auth/callback/google?code=ok&state=${encodeURIComponent(state)}`, {
      headers: { cookie: cookiesOf(start), "user-agent": userAgent },
    }),
    env,
  );
  google.mockRestore();
  return { cookie: cookiesOf(back), googleAddress: new URL(url), landsOn: back.headers.get("location") };
}

/** Asks the account API as the person with this cookie. */
export async function ask(env: AccountRouteEnv, cookie: string, method: string, path: string, body?: unknown) {
  return handleAccountRoute(
    new Request(`${SITE}${path}`, {
      method,
      headers: { cookie, origin: SITE, "sec-fetch-site": "same-origin" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
}
