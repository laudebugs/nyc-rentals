import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

/**
 * Writes a change of the filters to the address bar. `replace` keeps the Back button for leaving the page, not for
 * undoing each drag of the map. Text typed just before the person left the page is dropped, or it would bring them back.
 */
export function useWriteSearch<Search extends object>(
  path: "/" | "/affordable",
  read: (raw: Record<string, unknown>) => Search,
) {
  const router = useRouter();
  return useCallback(
    (change: (last: Search) => Search) => {
      if (router.latestLocation.pathname !== path) return;
      void router.navigate({ to: path, search: (last) => change(read(last)), replace: true, resetScroll: false });
    },
    [router, path, read],
  );
}
