import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useWriteSearch } from "../../web/lib/useWriteSearch";
import { type ManagersSearch, opensManager, readManagersSearch } from "../../web/managers/search";
import { ManagersPage } from "../../web/pages/ManagersPage";

export const Route = createFileRoute("/managers/")({
  validateSearch: readManagersSearch,
  head: () => ({ meta: [{ title: "Managers that rent direct — NYC Rentals" }] }),
  component: ManagersRoute,
});

function ManagersRoute() {
  const raw = Route.useSearch();
  // The router keeps the values that `validateSearch` leaves out, so they are read once more here.
  const search = useMemo(() => readManagersSearch({ ...raw }), [raw]);
  const writeSearch = useWriteSearch("/managers", readManagersSearch, opensManager);
  const change = useCallback(
    (changes: ManagersSearch) => writeSearch((last) => ({ ...last, ...changes })),
    [writeSearch],
  );
  return <ManagersPage search={search} onChange={change} />;
}
