import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "../web/pages/AdminPage";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Ingestion admin — NYC Rentals" }] }),
  component: AdminPage,
});
