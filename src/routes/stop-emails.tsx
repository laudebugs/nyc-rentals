import { createFileRoute } from "@tanstack/react-router";
import { StopEmailsPage } from "../web/pages/StopEmailsPage";
import { pageHead } from "../web/seo/page-head";

export const Route = createFileRoute("/stop-emails")({
  head: () => pageHead({ title: "Stop the emails", isHiddenFromSearch: true }),
  component: StopEmailsPage,
});
