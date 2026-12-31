import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

/**
 * Writes a change of the filters to the address bar. `replace` keeps the Back button for leaving the page, not for
 * undoing each drag of the map. Only a change that `isNewStep` calls one, such as opening a building, can be undone with
 * the Back button. Text typed just before the person left the page is dropped, or it would bring them back.
 */
export function useWriteSearch<Search extends object>(
  path: "/" | "/affordable" | "/managers" | "/saved",
  read: (raw: Record<string, unknown>) => Search,
  isNewStep: (last: Search, next: Search) => boolean = () => false,
) {
  const router = useRouter();
  return useCallback(
    (change: (last: Search) => Search) => {
      if (router.latestLocation.pathname !== path) return;
      const last = read(router.latestLocation.search);
      const next = change(last);
      void router.navigate({ to: path, search: next, replace: !isNewStep(last, next), resetScroll: false });
    },
    [router, path, read, isNewStep],
  );
}
