import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { type AffordableSearch, readAffordableSearch } from "../web/affordable/search";
import { useWriteSearch } from "../web/lib/useWriteSearch";
import { AffordablePage } from "../web/pages/AffordablePage";

export const Route = createFileRoute("/affordable")({
  validateSearch: readAffordableSearch,
  head: () => ({ meta: [{ title: "Affordable buildings — NYC Rentals" }] }),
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
  return <AffordablePage search={search} onChange={change} onClear={clear} />;
}
