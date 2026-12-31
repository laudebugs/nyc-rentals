import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import type { AffordableResponse } from "../shared/types";
import { type AffordableSearch, affordableAddress, readAffordableSearch } from "../web/affordable/search";
import { readPageData } from "../web/lib/read-page-data";
import { useWriteSearch } from "../web/lib/useWriteSearch";
import { AffordablePage } from "../web/pages/AffordablePage";
import { WaitingPage } from "../web/pages/WaitingPage";
import { pageHead } from "../web/seo/page-head";

/** The router would otherwise read the list again each time a filter changes the address. */
const FIRST_LIST_KEPT_MS = 5 * 60_000;

export const Route = createFileRoute("/affordable")({
  validateSearch: readAffordableSearch,
  // Only the list without filters. `useJson` asks for any other in the browser.
  loader: () => readPageData<AffordableResponse>(affordableAddress({})),
  staleTime: FIRST_LIST_KEPT_MS,
  pendingComponent: () => <WaitingPage currentHref="/affordable" label="Looking for affordable buildings" />,
  head: () =>
    pageHead({
      title: "Affordable apartments open now in New York",
      description:
        "Open housing lotteries, re-rentals and waiting lists in New York City on one map. Filter by income, bedrooms and borough, and see how to apply to each building.",
      path: "/affordable",
    }),
  component: AffordableRoute,
});

function AffordableRoute() {
  const raw = Route.useSearch();
  // The router keeps the values that `validateSearch` leaves out, so they are read once more here.
  const search = useMemo(() => readAffordableSearch({ ...raw }), [raw]);
  const writeSearch = useWriteSearch("/affordable", readAffordableSearch);
  const change = useCallback(
    (changes: AffordableSearch) => writeSearch((last) => ({ ...last, ...changes })),
    [writeSearch],
  );
  const clear = useCallback(() => writeSearch(() => ({})), [writeSearch]);
  return <AffordablePage first={Route.useLoaderData()} search={search} onChange={change} onClear={clear} />;
}
