import { useSyncExternalStore } from "react";

const neverChanges = () => () => {};

/** False on the server and in the first paint, so a control can show its plain HTML form until scripts run. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    neverChanges,
    () => true,
    () => false,
  );
}
