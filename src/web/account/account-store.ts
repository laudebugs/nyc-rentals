import { useEffect, useSyncExternalStore } from "react";
import type { AccountResponse, EmailFrequency, NewAlert } from "../../shared/account-types";
import { leaveAccount, startSync, stopSync } from "./saved-sync";

/** `loading` until the server answers. Nothing about accounts shows before that. */
export type AccountState = AccountResponse | { state: "loading" } | { state: "failed" };

const ACCOUNT = "/api/account";
const LOADING: AccountState = { state: "loading" };
const PLEASE_RETRY = "That did not work. Check your connection, then try again.";

let current: AccountState = LOADING;
let isAsked = false;
const listeners = new Set<() => void>();

function setAccount(next: AccountState) {
  current = next;
  if (next.state === "signed-in") startSync(next.account.userId);
  // Another device may have signed this one out.
  if (next.state === "signed-out") leaveAccount();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function loadAccount(): Promise<void> {
  isAsked = true;
  try {
    const response = await fetch(ACCOUNT);
    if (!response.ok) throw new Error(`${ACCOUNT} answered ${response.status}`);
    setAccount((await response.json()) as AccountResponse);
  } catch (error) {
    console.error("Could not read the account", error);
    setAccount({ state: "failed" });
  }
}

/** The account of the person, read once for the whole visit. */
export function useAccount(): AccountState {
  const account = useSyncExternalStore(
    subscribe,
    () => current,
    () => LOADING,
  );
  useEffect(() => {
    if (!isAsked) void loadAccount();
  }, []);
  return account;
}

/** Null when it worked, or else what to tell the person. */
type Fault = string | null;

async function changeAccount(method: string, path: string, body?: unknown): Promise<Fault> {
  try {
    const response = await fetch(`${ACCOUNT}${path}`, {
      method,
      body: body === undefined ? null : JSON.stringify(body),
    });
    const answer = (await response.json()) as AccountResponse & { error?: string };
    if (response.status === 401) setAccount({ state: "signed-out" });
    if (!response.ok) return response.status < 500 && answer.error ? answer.error : PLEASE_RETRY;
    setAccount(answer);
    return null;
  } catch (error) {
    console.error(`Could not change the account: ${method} ${path}`, error);
    return PLEASE_RETRY;
  }
}

export const makeAlert = (alert: NewAlert) => changeAccount("POST", "/alerts", alert);
export const switchAlert = (alertId: string, isOn: boolean) => changeAccount("PATCH", `/alerts/${alertId}`, { isOn });
export const setAlertRemoved = (alertId: string, isRemoved: boolean) =>
  changeAccount("PATCH", `/alerts/${alertId}`, { isRemoved });
export const setFrequency = (frequency: EmailFrequency) => changeAccount("PATCH", "/emails", { frequency });
export const restartEmails = () => changeAccount("PATCH", "/emails", { areStopped: false });
export const signOutDevice = (deviceId: string) => changeAccount("DELETE", `/devices/${deviceId}`);

export async function deleteAccount(): Promise<Fault> {
  stopSync();
  return changeAccount("DELETE", "");
}

const postAuth = (path: string, body: object) =>
  fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const AFTER_SIGN_IN_KEY = "nyc-rentals-after-sign-in";

/** What to go on with once Google sent the person back. */
interface AfterSignIn {
  page: string;
  /** The person was making an alert there. */
  opensAlert: boolean;
}

/** Leaves for Google. `after` is where the person was, when that is not the account page. */
export async function signInWithGoogle(after: AfterSignIn | null = null): Promise<Fault> {
  try {
    if (after) window.sessionStorage.setItem(AFTER_SIGN_IN_KEY, JSON.stringify(after));
    else window.sessionStorage.removeItem(AFTER_SIGN_IN_KEY);
  } catch {
    // Without storage the person lands on the account page.
  }
  try {
    const response = await postAuth("sign-in/social", {
      provider: "google",
      callbackURL: "/account",
      errorCallbackURL: "/account",
    });
    const { url } = (await response.json()) as { url?: string };
    if (!response.ok || !url) throw new Error(`Sign-in answered ${response.status}`);
    window.location.assign(url);
    return null;
  } catch (error) {
    console.error("Could not start the sign-in", error);
    return PLEASE_RETRY;
  }
}

export function readAfterSignIn(): AfterSignIn | null {
  try {
    return JSON.parse(window.sessionStorage.getItem(AFTER_SIGN_IN_KEY) ?? "null") as AfterSignIn | null;
  } catch {
    return null;
  }
}

export function forgetAfterSignIn() {
  try {
    window.sessionStorage.removeItem(AFTER_SIGN_IN_KEY);
  } catch {
    // A browser that blocks storage kept nothing.
  }
}

export async function signOut(): Promise<Fault> {
  try {
    const response = await postAuth("sign-out", {});
    if (!response.ok) throw new Error(`Sign-out answered ${response.status}`);
    setAccount({ state: "signed-out" });
    return null;
  } catch (error) {
    console.error("Could not sign out", error);
    return PLEASE_RETRY;
  }
}
