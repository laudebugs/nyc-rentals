import { createFileRoute } from "@tanstack/react-router";
import { useCallback } from "react";
import { useWriteSearch } from "../web/lib/useWriteSearch";
import { SavedPage } from "../web/pages/SavedPage";
import { readSavedSearch, type SavedSearch } from "../web/saved/search";
import { pageHead } from "../web/seo/page-head";

export const Route = createFileRoute("/saved")({
  validateSearch: readSavedSearch,
  head: () => pageHead({ title: "Saved buildings", isHiddenFromSearch: true }),
  component: SavedRoute,
});

function SavedRoute() {
  const { view } = readSavedSearch({ ...Route.useSearch() });
  const writeSearch = useWriteSearch("/saved", readSavedSearch);
  const showView = useCallback((next: SavedSearch["view"]) => writeSearch(() => ({ view: next })), [writeSearch]);
  return <SavedPage view={view} onViewChange={showView} />;
}
