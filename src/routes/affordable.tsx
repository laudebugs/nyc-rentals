import { createFileRoute } from "@tanstack/react-router";
import { readAffordableSearch } from "../web/affordable/search";
import { AffordablePage } from "../web/pages/AffordablePage";

export const Route = createFileRoute("/affordable")({
  validateSearch: readAffordableSearch,
  head: () => ({ meta: [{ title: "Affordable buildings — NYC Rentals" }] }),
  component: AffordableRoute,
});

function AffordableRoute() {
  const navigate = Route.useNavigate();
  return (
    <AffordablePage
      search={Route.useSearch()}
      onChange={(change) =>
        void navigate({ search: (last) => ({ ...last, ...change }), replace: true, resetScroll: false })
      }
      onClear={() => void navigate({ search: {}, replace: true, resetScroll: false })}
    />
  );
}
