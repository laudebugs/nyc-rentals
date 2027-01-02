import { createFileRoute } from "@tanstack/react-router";
import { text, withoutBlanks } from "../web/lib/search-values";
import { AccountPage } from "../web/pages/AccountPage";
import { pageHead } from "../web/seo/page-head";

export const Route = createFileRoute("/account")({
  // The sign-in adds the error.
  validateSearch: (raw: Record<string, unknown>): { error?: string } => withoutBlanks({ error: text(raw.error) }),
  head: () => pageHead({ title: "Your account", isHiddenFromSearch: true }),
  component: AccountRoute,
});

function AccountRoute() {
  return <AccountPage signInError={Route.useSearch().error} />;
}
