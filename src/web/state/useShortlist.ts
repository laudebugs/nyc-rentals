import { useSyncExternalStore } from "react";
import { todayInNewYork } from "../../lib/today";
import type { BuildingToSave, SavedBuilding, SavedEntry } from "../../shared/saved-buildings";
import {
  type ChangeTimes,
  readChangeTimes,
  readShortlist,
  type SavedChange,
  type Shortlist,
  toSavedEntries,
  withAccountEntries,
  withBuilding,
  withChange,
  withChangeTimes,
  writeShortlist,
} from "./shortlist";

const STORAGE_KEY = "nyc-rentals-shortlist";

interface ShortlistState {
  buildings: Shortlist;
  /** The last building taken out and its place, so it can come back with its notes. */
  lastRemoval: { removed: SavedBuilding; index: number } | null;
  changedAt: ChangeTimes;
  /** False when the browser refused to store the list, as some private windows do. */
  isKept: boolean;
}

const NOTHING_SAVED: ShortlistState = { buildings: [], changedAt: {}, lastRemoval: null, isKept: true };

/** Null until the browser's storage is first read, which the server cannot do. */
let state: ShortlistState | null = null;
const listeners = new Set<() => void>();
/** Hears about changes that the person made here, and not about those from another tab or from the account. */
const changeListeners = new Set<() => void>();

function readStorage(): Pick<ShortlistState, "buildings" | "changedAt"> {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    return { buildings: readShortlist(text), changedAt: readChangeTimes(text) };
  } catch {
    // A browser that blocks storage throws on any use of it.
    return NOTHING_SAVED;
  }
}

function currentState(): ShortlistState {
  state ??= { ...NOTHING_SAVED, ...readStorage() };
  return state;
}

function setState(next: ShortlistState) {
  state = next;
  for (const listener of listeners) listener();
}

function store(buildings: Shortlist, changedAt: ChangeTimes, lastRemoval: ShortlistState["lastRemoval"]) {
  let isKept = true;
  try {
    window.localStorage.setItem(STORAGE_KEY, writeShortlist(buildings, changedAt));
  } catch (error) {
    console.error("The browser did not store the saved buildings", error);
    isKept = false;
  }
  setState({ buildings, changedAt, lastRemoval, isKept });
}

/** Stores the list and tells every reader. The last removal can be undone until its building is back in the list. */
function storeAndNotify(buildings: Shortlist, removal = currentState().lastRemoval) {
  const last = currentState();
  const isBack = buildings.some(({ bbl }) => bbl === removal?.removed.bbl);
  const changedAt = withChangeTimes(last.changedAt, last.buildings, buildings, Date.now());
  store(buildings, changedAt, isBack ? null : removal);
  for (const listener of changeListeners) listener();
}

export const currentEntries = (): SavedEntry[] => toSavedEntries(currentState().buildings, currentState().changedAt);

/** Takes in what the account holds. `sent` is what it was told. A building changed here since then stays as it is. */
export function takeInEntries(entries: readonly SavedEntry[], sent: readonly SavedEntry[]) {
  const { buildings, changedAt, lastRemoval } = currentState();
  const merged = withAccountEntries(toSavedEntries(buildings, changedAt), entries, sent);
  store(merged.buildings, merged.changedAt, lastRemoval);
}

/** Puts another list in the place of this browser's own. */
export function replaceEntries(entries: readonly SavedEntry[]) {
  const { buildings, changedAt } = withAccountEntries([], entries, []);
  store(buildings, changedAt, null);
}

export function onChangeHere(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Another tab changed the list. A null key means that everything was cleared. */
function followOtherTabs({ key }: StorageEvent) {
  if (key === STORAGE_KEY || key === null) setState({ ...NOTHING_SAVED, ...readStorage() });
}

/** The page keeps following other tabs without a listener, so the state and its undo last from one page to the next. */
function subscribe(listener: () => void) {
  // Adding the same function again changes nothing.
  window.addEventListener("storage", followOtherTabs);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useShortlist = (): ShortlistState => useSyncExternalStore(subscribe, currentState, () => NOTHING_SAVED);

export const saveBuilding = (building: BuildingToSave) =>
  storeAndNotify(withBuilding(currentState().buildings, building, todayInNewYork()));

export const changeSaved = (bbl: string, change: SavedChange) =>
  storeAndNotify(withChange(currentState().buildings, bbl, change));

export function removeSaved(bbl: string) {
  const { buildings } = currentState();
  const index = buildings.findIndex((saved) => saved.bbl === bbl);
  const removed = buildings[index];
  if (removed)
    storeAndNotify(
      buildings.filter((saved) => saved !== removed),
      { removed, index },
    );
}

export function undoRemoval() {
  const { buildings, lastRemoval } = currentState();
  if (!lastRemoval) return;
  const { removed, index } = lastRemoval;
  storeAndNotify([...buildings.slice(0, index), removed, ...buildings.slice(index)]);
}

export const forgetRemoval = () => setState({ ...currentState(), lastRemoval: null });
