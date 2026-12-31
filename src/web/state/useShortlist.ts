import { useSyncExternalStore } from "react";
import { todayInNewYork } from "../lib/today";
import {
  type BuildingToSave,
  readShortlist,
  type SavedBuilding,
  type SavedChange,
  type Shortlist,
  withBuilding,
  withChange,
  writeShortlist,
} from "./shortlist";

const STORAGE_KEY = "nyc-rentals-shortlist";

interface ShortlistState {
  buildings: Shortlist;
  /** The last building taken out and its place, so it can come back with its notes. */
  lastRemoval: { removed: SavedBuilding; index: number } | null;
  /** False when the browser refused to store the list, as some private windows do. */
  isKept: boolean;
}

const NOTHING_SAVED: ShortlistState = { buildings: [], lastRemoval: null, isKept: true };

/** Null until the browser's storage is first read, which the server cannot do. */
let state: ShortlistState | null = null;
const listeners = new Set<() => void>();

function readStorage(): Shortlist {
  try {
    return readShortlist(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // A browser that blocks storage throws on any use of it.
    return [];
  }
}

function currentState(): ShortlistState {
  state ??= { ...NOTHING_SAVED, buildings: readStorage() };
  return state;
}

function setState(next: ShortlistState) {
  state = next;
  for (const listener of listeners) listener();
}

/**
 * Stores the list and tells every reader. Any change but a removal ends the chance to undo the last one, because the
 * building may be back or its place taken.
 */
function storeAndNotify(buildings: Shortlist, lastRemoval: ShortlistState["lastRemoval"] = null) {
  let isKept = true;
  try {
    window.localStorage.setItem(STORAGE_KEY, writeShortlist(buildings));
  } catch (error) {
    console.error("The browser did not store the saved buildings", error);
    isKept = false;
  }
  setState({ buildings, lastRemoval, isKept });
}

/** Another tab changed the list. A null key means that everything was cleared. */
function followOtherTabs({ key }: StorageEvent) {
  if (key === STORAGE_KEY || key === null) setState({ ...NOTHING_SAVED, buildings: readStorage() });
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", followOtherTabs);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("storage", followOtherTabs);
    // Nobody hears of changes from here on, so the next reader looks again. A list that was not stored has only this copy.
    if (state?.isKept) state = null;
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
