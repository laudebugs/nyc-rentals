import { createFileRoute } from "@tanstack/react-router";
import type { ManagerDetailResponse } from "../../shared/types";
import { readPageData } from "../../web/lib/read-page-data";
import { ManagerPage, managerAddress } from "../../web/pages/ManagerPage";
import { WaitingPage } from "../../web/pages/WaitingPage";
import { describeManager } from "../../web/seo/describe";
import { pageHead } from "../../web/seo/page-head";
import { breadcrumbs, managerData } from "../../web/seo/structured-data";

function headOf(detail: ManagerDetailResponse) {
  const { entityName, slug } = detail.manager;
  const path = `/managers/${slug}`;
  return pageHead({
    title: `${entityName} apartments in New York`,
    description: describeManager(detail),
    path,
    structuredData: [
      managerData(detail),
      breadcrumbs([
        { name: "Managers", path: "/managers" },
        { name: entityName, path },
      ]),
    ],
  });
}

export const Route = createFileRoute("/managers/$slug")({
  loader: ({ params }) => readPageData<ManagerDetailResponse>(managerAddress(params.slug)),
  head: ({ loaderData }) => (loaderData ? headOf(loaderData.data) : pageHead({ title: "Manager", isPrivate: true })),
  pendingMs: 0,
  pendingComponent: () => <WaitingPage currentHref="/managers" label="Looking for the manager" />,
  component: ManagerRoute,
});

function ManagerRoute() {
  const { slug } = Route.useParams();
  // The key starts afresh for another manager, instead of showing the last one's buildings under a new name.
  return <ManagerPage key={slug} slug={slug} first={Route.useLoaderData()} />;
}
