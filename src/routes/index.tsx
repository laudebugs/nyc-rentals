import { createFileRoute } from "@tanstack/react-router";
import { useCallback } from "react";
import { changeSearch, clearFilters, type ExplorerSearch, readExplorerSearch } from "../web/explorer/search";
import { ExplorerPage } from "../web/pages/ExplorerPage";

export const Route = createFileRoute("/")({
  validateSearch: readExplorerSearch,
  head: () => ({ meta: [{ title: "Search buildings — NYC Rentals" }] }),
  component: SearchRoute,
});

/** Keeps the whole search in the address bar, so a link or a reload brings the same page back. */
function SearchRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const change = useCallback(
    // `replace` keeps the Back button for leaving the page, not for undoing each drag of the map.
    (changes: ExplorerSearch) =>
      void navigate({ search: (last) => changeSearch(last, changes), replace: true, resetScroll: false }),
    [navigate],
  );
  const clear = useCallback(
    () => void navigate({ search: (last) => clearFilters(last), replace: true, resetScroll: false }),
    [navigate],
  );
  return <ExplorerPage search={search} onChange={change} onClear={clear} />;
}
