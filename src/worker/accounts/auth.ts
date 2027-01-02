import { betterAuth } from "better-auth";
import { SITE_NAME, SITE_URL } from "../../shared/site";
import type { SignInKeys } from "./env";

const DAY_SECONDS = 24 * 60 * 60;
const AUTH_PATH = "/api/auth";
/** Better Auth can do more, such as change an email address. Nothing in the app asks for the rest, so it stays shut. */
const OPEN_PATHS = new Set(["/sign-in/social", "/callback/google", "/sign-out"]);

/** A cookie must only ever be made for the site's own address, so a strange `Host` header never counts. */
function siteAddressOf(request: Request): string {
  const { hostname, origin } = new URL(request.url);
  return hostname === "localhost" || hostname === "127.0.0.1" ? origin : SITE_URL;
}

/** We ask Google who the person is, once. Its keys would let us ask again, so they are not kept. */
const withoutKeys = async <Account extends object>(account: Account) => ({
  data: { ...account, accessToken: null, refreshToken: null, idToken: null },
});

export function createAuth(keys: SignInKeys, request: Request) {
  return betterAuth({
    appName: SITE_NAME,
    baseURL: siteAddressOf(request),
    basePath: AUTH_PATH,
    secret: keys.secret,
    database: keys.db,
    socialProviders: {
      google: {
        clientId: keys.googleClientId,
        clientSecret: keys.googleClientSecret,
        // Someone with two Google accounts must be able to pick.
        prompt: "select_account",
      },
    },
    session: { expiresIn: 90 * DAY_SECONDS, updateAge: DAY_SECONDS },
    account: { updateAccountOnSignIn: false },
    databaseHooks: {
      account: { create: { before: withoutKeys } },
      user: { create: { before: async (user) => ({ data: { ...user, image: null } }) } },
    },
    advanced: {
      ipAddress: { disableIpTracking: true },
      // It would read the shape of the tables again for each request. A test compares them instead.
      database: { validateSchema: false },
    },
    // `visitor-limits.ts` counts these requests already.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
  });
}

export const isOpenAuthPath = (pathname: string): boolean => OPEN_PATHS.has(pathname.slice(AUTH_PATH.length));
