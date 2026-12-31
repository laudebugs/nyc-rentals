import { createFileRoute } from "@tanstack/react-router";
import type { ManagerDetailResponse } from "../../shared/types";
import { managerApiAddress } from "../../web/lib/api-addresses";
import { readPageData } from "../../web/lib/read-page-data";
import { ManagerPage } from "../../web/pages/ManagerPage";
import { WaitingPage } from "../../web/pages/WaitingPage";
import { describeManager } from "../../web/seo/describe";
import { pageHead } from "../../web/seo/page-head";
import { breadcrumbsSchema, managerSchema } from "../../web/seo/structured-data";

function headOf(detail: ManagerDetailResponse) {
  const { entityName, slug } = detail.manager;
  const path = `/managers/${slug}`;
  return pageHead({
    title: `${entityName} apartments in New York`,
    description: describeManager(detail),
    path,
    structuredData: [
      managerSchema(detail),
      breadcrumbsSchema([
        { name: "Managers", path: "/managers" },
        { name: entityName, path },
      ]),
    ],
  });
}

export const Route = createFileRoute("/managers/$slug")({
  loader: ({ params }) => readPageData<ManagerDetailResponse>(managerApiAddress(params.slug)),
  head: ({ loaderData }) =>
    loaderData ? headOf(loaderData.data) : pageHead({ title: "Manager", isHiddenFromSearch: true }),
  pendingComponent: () => <WaitingPage currentHref="/managers" label="Looking for the manager" />,
  component: ManagerRoute,
});

function ManagerRoute() {
  const { slug } = Route.useParams();
  // The key starts afresh for another manager, instead of showing the last one's buildings under a new name.
  return <ManagerPage key={slug} slug={slug} firstAnswer={Route.useLoaderData()} />;
}
