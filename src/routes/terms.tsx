import { createFileRoute } from "@tanstack/react-router";
import { TermsPage } from "../web/pages/TermsPage";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms and signs — NYC Rentals" }] }),
  component: TermsPage,
});
