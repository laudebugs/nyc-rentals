import type { Day } from "../../lib/days";
import { todayInNewYork } from "../../lib/today";
import { type AccountResponse, type AlertPreviewResponse, MOST_ALERT_HOMES } from "../../shared/account-types";
import { isRecord } from "../../shared/saved-buildings";
import { badRequest, jsonResponse, notFound } from "../api/http";
import { isCrossSiteMutation } from "../cross-site";
import {
  deleteAccount,
  exportAccount,
  type Person,
  readAccount,
  readFrequency,
  setFrequency,
  signOutDevice,
} from "./account";
import { findAlertHomes } from "./alert-homes";
import { addAlert, alertsInUse, type Databases, markTold, readNewAlert, setAlertRemoved, switchAlert } from "./alerts";
import { type AccountsEnv, readMailer, readSignInKeys, type SignInKeys } from "./env";
import { readSentEntries, syncSaved } from "./saved";
import { countOne } from "./totals";

export interface AccountRouteEnv extends AccountsEnv {
  DB: D1Database;
}

/** The library puts `__Secure-` before the name on a site with HTTPS. */
const SESSION_COOKIE = /better-auth\.session_token=/;
/** More than the longest list of saved buildings takes. */
const LARGEST_BODY = 8_000_000;
const PRIVATE = { cacheControl: "private, no-store" };

const privateJson = (payload: unknown, headers?: Record<string, string>) =>
  jsonResponse(payload, { ...PRIVATE, headers });
const refuse = (error: string, status: number) => jsonResponse({ error }, { status, ...PRIVATE });

interface Visit {
  request: Request;
  env: AccountRouteEnv;
  databases: Databases;
  person: Person;
  today: Day;
}

/** Answers `/api/auth/*`, `/api/account*` and `/api/email/stop`. Nothing here may be stored by a cache. */
export async function handleAccountRoute(request: Request, env: AccountRouteEnv): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/email/stop") return stopEmails(request, env);
  const keys = readSignInKeys(env);
  if (pathname === "/api/account/preview") return previewAlert(request, env);
  if (!keys) {
    const closed: AccountResponse = { state: "closed" };
    return pathname === "/api/account" && request.method === "GET"
      ? privateJson(closed)
      : refuse("Accounts are not open on this server.", 404);
  }
  if (request.method !== "GET" && isCrossSiteMutation(request)) return refuse("Cross-site change rejected", 403);
  const isAuthPath = pathname.startsWith("/api/auth/");
  // Most visitors have no account. They must not wait for the library, which is large.
  if (!isAuthPath && !SESSION_COOKIE.test(request.headers.get("cookie") ?? "")) return answerStranger(request);
  const { createAuth, isOpenAuthPath } = await import("./auth");
  if (isAuthPath) {
    if (!isOpenAuthPath(pathname)) return notFound("Not found", { path: pathname });
    return createAuth(keys, request).handler(request);
  }
  const session = await createAuth(keys, request).api.getSession({ headers: request.headers, returnHeaders: true });
  const signedIn = session.response;
  if (!signedIn) return answerStranger(request);
  const { user, session: device } = signedIn;
  const response = await answerPerson({
    request,
    env,
    databases: databasesOf(env, keys),
    person: { userId: user.id, sessionId: device.id, name: user.name, email: user.email },
    today: todayInNewYork(),
  });
  // A visit makes the session last longer, and the cookie must say so too.
  for (const cookie of session.headers.getSetCookie()) response.headers.append("set-cookie", cookie);
  return response;
}

/** Someone who is not signed in may only ask whether they are. */
function answerStranger(request: Request): Response {
  const signedOut: AccountResponse = { state: "signed-out" };
  const asksForState = request.method === "GET" && new URL(request.url).pathname === "/api/account";
  return asksForState ? privateJson(signedOut) : refuse("Sign in first.", 401);
}

const databasesOf = (env: AccountRouteEnv, keys: SignInKeys): Databases => ({ db: env.DB, accounts: keys.db });

async function answerWithAccount({ env, databases, person, today }: Visit): Promise<Response> {
  const account = await readAccount(databases.accounts, person, today);
  const payload: AccountResponse = { state: "signed-in", canEmail: readMailer(env) !== null, account };
  return privateJson(payload);
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > LARGEST_BODY) return null;
  try {
    const body: unknown = JSON.parse(text);
    return isRecord(body) ? body : null;
  } catch {
    return null;
  }
}

async function answerPerson(visit: Visit): Promise<Response> {
  const { request, databases, person, today } = visit;
  const { accounts } = databases;
  const { pathname } = new URL(request.url);
  const [part = "", id = "", ...rest] = pathname.slice("/api/account".length).split("/").filter(Boolean);
  const asked = rest.length > 0 ? "" : `${request.method} ${part}${id && "/:id"}`;
  switch (asked) {
    case "GET ":
      return answerWithAccount(visit);
    case "DELETE ":
      await deleteAccount(accounts, person.userId);
      return privateJson({ state: "signed-out" } satisfies AccountResponse);
    case "GET data":
      return privateJson(await exportAccount(accounts, person, today), {
        "content-disposition": 'attachment; filename="nyc-rentals-account.json"',
      });
    case "POST saved":
      return answerSync(visit);
    case "POST alerts":
      return answerNewAlert(visit);
    case "PATCH alerts/:id":
      return answerAlertChange(visit, id);
    case "PATCH emails":
      return answerEmailChange(visit);
    case "DELETE devices/:id":
      return (await signOutDevice(accounts, person, id)) ? answerWithAccount(visit) : notFound("No such device");
    default:
      return notFound("Not found", { path: pathname });
  }
}

async function answerSync({ request, databases, person }: Visit): Promise<Response> {
  const body = await readBody(request);
  const now = Date.now();
  const sent = readSentEntries(body?.entries, now);
  if (!sent) return badRequest("Expected the saved buildings as entries");
  const isFirst = body?.isFirst === true;
  return privateJson({ entries: await syncSaved(databases.accounts, person.userId, sent, { isFirst, now }) });
}

async function answerNewAlert(visit: Visit): Promise<Response> {
  const alert = readNewAlert(await readBody(visit.request));
  if (!alert) return badRequest("This is not an alert");
  const added = await addAlert(visit.databases, visit.person.userId, alert, visit.today);
  return added.ok ? answerWithAccount(visit) : badRequest(added.error);
}

async function answerAlertChange(visit: Visit, alertId: string): Promise<Response> {
  const { databases, person, today } = visit;
  const { isOn, isRemoved } = (await readBody(visit.request)) ?? {};
  let isFound: boolean;
  if (typeof isRemoved === "boolean") {
    isFound = await setAlertRemoved(databases.accounts, person.userId, alertId, isRemoved ? today : null);
  } else if (typeof isOn === "boolean") {
    isFound = await switchAlert(databases, person.userId, alertId, isOn, today);
  } else {
    return badRequest("Expected isOn or isRemoved");
  }
  return isFound ? answerWithAccount(visit) : notFound("No such alert");
}

async function answerEmailChange(visit: Visit): Promise<Response> {
  const { accounts } = visit.databases;
  const { userId } = visit.person;
  const body = await readBody(visit.request);
  const frequency = readFrequency(body?.frequency);
  if (frequency) {
    await setFrequency(accounts, userId, frequency);
  } else if (body?.areStopped === false) {
    // The news that came while the emails were stopped is on the page already.
    const alerts = await alertsInUse(accounts, userId);
    await markTold(
      accounts,
      alerts.map(({ alertId }) => alertId),
      visit.today,
    );
    await accounts.prepare("UPDATE alert_settings SET is_stopped = 0 WHERE user_id = ?").bind(userId).run();
  } else {
    return badRequest("Expected a frequency, or areStopped as false");
  }
  return answerWithAccount(visit);
}

/** How many homes an alert would start with. It reads public data only, so it needs no account. */
async function previewAlert(request: Request, env: AccountRouteEnv): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const kind = searchParams.get("kind");
  if (request.method !== "GET" || (kind !== "search" && kind !== "affordable")) return badRequest("Unknown alert");
  const query = searchParams.get("query") ?? "";
  const found = await findAlertHomes(env.DB, { kind, query }, [], todayInNewYork());
  if (!found.ok) return badRequest(found.error);
  const payload: AlertPreviewResponse = {
    matchCount: Math.min(found.homes.length, MOST_ALERT_HOMES),
    isTooWide: found.homes.length > MOST_ALERT_HOMES,
  };
  return privateJson(payload);
}

/**
 * Stops every email to the person whose token this is. Gmail and others send the POST themselves, from their own
 * servers. A GET only opens our page with the button, because mail scanners follow links.
 */
async function stopEmails(request: Request, env: AccountRouteEnv): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (request.method === "GET" || request.method === "HEAD") {
    return new Response(null, {
      status: 302,
      headers: { location: `/stop-emails#${encodeURIComponent(token)}`, "cache-control": "no-store" },
    });
  }
  if (request.method !== "POST") return refuse("Method not allowed", 405);
  const accounts = env.ACCOUNTS_DB;
  if (!accounts || !token) return notFound("This link does not work");
  const settings = await accounts
    .prepare("SELECT user_id, is_stopped FROM alert_settings WHERE stop_token = ?")
    .bind(token)
    .first<{ user_id: string; is_stopped: number }>();
  if (!settings) return notFound("This link does not work");
  if (settings.is_stopped === 0) {
    await accounts.prepare("UPDATE alert_settings SET is_stopped = 1 WHERE user_id = ?").bind(settings.user_id).run();
    await countOne(accounts, "emails-stopped", todayInNewYork());
  }
  return privateJson({ areStopped: true });
}
