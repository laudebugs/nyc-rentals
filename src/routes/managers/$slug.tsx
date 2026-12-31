import { createFileRoute } from "@tanstack/react-router";
import { ManagerPage } from "../../web/pages/ManagersPage";

export const Route = createFileRoute("/managers/$slug")({
  head: () => ({ meta: [{ title: "Manager — NYC Rentals" }] }),
  component: ManagerRoute,
});

function ManagerRoute() {
  const { slug } = Route.useParams();
  // The key starts afresh for another manager, instead of showing the last one's buildings under a new name.
  return <ManagerPage key={slug} slug={slug} />;
}
