import { createFileRoute } from "@tanstack/react-router";
import { TermsPage } from "../web/pages/TermsPage";
import { pageHead } from "../web/seo/page-head";
import { TERMS_SCHEMA } from "../web/seo/structured-data";

export const Route = createFileRoute("/terms")({
  head: () =>
    pageHead({
      title: "New York renting terms",
      description:
        "What rent-stabilized, Mitchell-Lama, housing lottery, area median income, co-op and other New York renting words mean, with a link to the official source.",
      path: "/terms",
      structuredData: [TERMS_SCHEMA],
    }),
  component: TermsPage,
});
