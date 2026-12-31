import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { readPageData } from "../../web/lib/read-page-data";
import { useWriteSearch } from "../../web/lib/useWriteSearch";
import { type ManagersSearch, opensManager, readManagersSearch } from "../../web/managers/search";
import { MANAGERS_ADDRESS, ManagersPage, type ManagersResponse } from "../../web/pages/ManagersPage";
import { WaitingPage } from "../../web/pages/WaitingPage";
import { pageHead } from "../../web/seo/page-head";

/** The router would otherwise read the managers again each time a filter changes the address. */
const MANAGERS_KEPT_MS = 5 * 60_000;

export const Route = createFileRoute("/managers/")({
  validateSearch: readManagersSearch,
  loader: () => readPageData<ManagersResponse>(MANAGERS_ADDRESS),
  staleTime: MANAGERS_KEPT_MS,
  pendingComponent: () => <WaitingPage currentHref="/managers" label="Looking for managers" />,
  head: () =>
    pageHead({
      title: "No-broker apartments: managers that rent direct",
      description:
        "New York building managers that lease their own apartments, with leasing contacts, application rules and a map of their buildings. Write or call without a broker.",
      path: "/managers",
    }),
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
  return <ManagersPage first={Route.useLoaderData()} search={search} onChange={change} />;
}
