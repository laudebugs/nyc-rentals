import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "../web/pages/AdminPage";
import { pageHead } from "../web/seo/page-head";

export const Route = createFileRoute("/admin")({
  head: () => pageHead({ title: "Ingestion admin", isHiddenFromSearch: true }),
  component: AdminPage,
});
