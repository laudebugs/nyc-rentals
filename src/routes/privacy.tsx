import { createFileRoute } from "@tanstack/react-router";
import { PrivacyPage } from "../web/pages/PrivacyPage";
import { pageHead } from "../web/seo/page-head";

export const Route = createFileRoute("/privacy")({
  head: () =>
    pageHead({
      title: "Privacy policy",
      description:
        "What NYC Rentals keeps about you, with and without an account, who helps us run the site, and how to delete everything.",
      path: "/privacy",
    }),
  component: PrivacyPage,
});
