import type { SavedEntry } from "../../shared/saved-buildings";
import { currentEntries, onChangeHere, replaceEntries, takeInEntries } from "../state/useShortlist";
import { type ListOwner, planSync, readOwner } from "./list-owner";

const OWNER_KEY = "nyc-rentals-shortlist-owner";
/** Typing a note changes the list with every letter. */
const PAUSE_MS = 1500;

let userId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let isBusy = false;
let isStale = false;

function loadOwner(): ListOwner | null {
  try {
    return readOwner(window.localStorage.getItem(OWNER_KEY));
  } catch {
    return null;
  }
}

function keepOwner(owner: ListOwner | null) {
  try {
    if (owner) window.localStorage.setItem(OWNER_KEY, JSON.stringify(owner));
    else window.localStorage.removeItem(OWNER_KEY);
  } catch {
    // Without storage every visit counts as the first, which joins the lists and loses nothing.
  }
}

async function sync(): Promise<void> {
  if (!userId || isBusy) {
    isStale = isBusy;
    return;
  }
  isBusy = true;
  isStale = false;
  clearTimeout(timer);
  timer = undefined;
  const person = userId;
  try {
    const plan = planSync(loadOwner(), person, currentEntries());
    const response = await fetch("/api/account/saved", {
      method: "POST",
      body: JSON.stringify({ entries: plan.entries, isFirst: plan.isFirst }),
    });
    if (!response.ok) throw new Error(`The account answered ${response.status}`);
    const { entries } = (await response.json()) as { entries: SavedEntry[] };
    // The person may have signed out in the meantime.
    if (userId !== person) return;
    if (plan.replacesList) replaceEntries(entries);
    else takeInEntries(entries, plan.entries);
    keepOwner({ userId: person, leftAt: null });
  } catch (error) {
    // The list is safe in this browser, and the next change or visit tries again.
    console.error("Could not bring the saved buildings to the account", error);
  } finally {
    isBusy = false;
    if (isStale) void sync();
  }
}

function syncSoon() {
  clearTimeout(timer);
  timer = setTimeout(() => void sync(), PAUSE_MS);
}

function syncWhenSeen() {
  const isWaiting = timer !== undefined;
  // A pause could end after the page is gone.
  if (document.visibilityState === "visible" || isWaiting) void sync();
}

const syncNow = () => void sync();
let stopListening: (() => void) | null = null;

/** Keeps the saved buildings of this browser and of the account the same. */
export function startSync(person: string) {
  if (userId === person) return;
  userId = person;
  stopListening?.();
  const forgetChanges = onChangeHere(syncSoon);
  document.addEventListener("visibilitychange", syncWhenSeen);
  window.addEventListener("online", syncNow);
  stopListening = () => {
    forgetChanges();
    document.removeEventListener("visibilitychange", syncWhenSeen);
    window.removeEventListener("online", syncNow);
  };
  void sync();
}

/** After an account was deleted. The list stays in this browser and belongs to nobody. */
export function stopSync() {
  halt();
  keepOwner(null);
}

/** After a sign-out. The list stays in this browser, and remembers whose it was. */
export function leaveAccount() {
  halt();
  const owner = loadOwner();
  if (owner && owner.leftAt === null) keepOwner({ ...owner, leftAt: Date.now() });
}

function halt() {
  clearTimeout(timer);
  timer = undefined;
  userId = null;
  stopListening?.();
  stopListening = null;
}
