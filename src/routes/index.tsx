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
import { pageHead } from "../web/seo/page-head";
import { WEBSITE_SCHEMA } from "../web/seo/structured-data";

export const Route = createFileRoute("/")({
  validateSearch: readExplorerSearch,
  head: ({ match }) =>
    pageHead({
      title: "New York apartments and who runs them",
      description:
        "Search 172,000 New York apartment buildings on a map. See homes to rent, who manages each building and how to reach them, trains, rent-stabilized homes and city records.",
      path: "/",
      // The panel names agents, and the building has a page of its own to find.
      isHiddenFromSearch: match.search.building !== undefined,
      structuredData: [WEBSITE_SCHEMA],
    }),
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
