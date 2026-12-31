import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import {
  changeSearch,
  clearFilters,
  type ExplorerSearch,
  opensBuilding,
  readExplorerSearch,
} from "../web/explorer/search";
import { useWriteSearch } from "../web/lib/useWriteSearch";
import { ExplorerPage } from "../web/pages/ExplorerPage";

export const Route = createFileRoute("/")({
  validateSearch: readExplorerSearch,
  head: () => ({ meta: [{ title: "Search buildings — NYC Rentals" }] }),
  component: SearchRoute,
});

/** Keeps the whole search in the address bar, so a link or a reload brings the same page back. */
function SearchRoute() {
  const raw = Route.useSearch();
  // The router keeps the values that `validateSearch` leaves out, so they are read once more here.
  const search = useMemo(() => readExplorerSearch({ ...raw }), [raw]);
  const writeSearch = useWriteSearch("/", readExplorerSearch, opensBuilding);
  const change = useCallback(
    (changes: ExplorerSearch) => writeSearch((last) => changeSearch(last, changes)),
    [writeSearch],
  );
  const clear = useCallback(() => writeSearch(clearFilters), [writeSearch]);
  return <ExplorerPage search={search} onChange={change} onClear={clear} />;
}
