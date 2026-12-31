import { createFileRoute } from "@tanstack/react-router";
import type { BuildingDetailResponse } from "../../shared/types";
import { formatAddress } from "../../web/lib/address";
import { buildingApiAddress } from "../../web/lib/api-addresses";
import { readPageData } from "../../web/lib/read-page-data";
import { BuildingPage } from "../../web/pages/BuildingPage";
import { WaitingPage } from "../../web/pages/WaitingPage";
import { buildingTitle, describeBuilding } from "../../web/seo/describe";
import { pageHead } from "../../web/seo/page-head";
import { withoutPrivateNames } from "../../web/seo/public-building";
import { breadcrumbsSchema, buildingSchema } from "../../web/seo/structured-data";

function headOf(detail: BuildingDetailResponse) {
  const path = `/buildings/${detail.building.bbl}`;
  return pageHead({
    title: buildingTitle(detail),
    description: describeBuilding(detail),
    path,
    structuredData: [
      buildingSchema(detail),
      breadcrumbsSchema([
        { name: "Buildings", path: "/" },
        { name: formatAddress(detail.building.address), path },
      ]),
    ],
  });
}

export const Route = createFileRoute("/buildings/$bbl")({
  loader: async ({ params }) => {
    const answer = await readPageData<BuildingDetailResponse>(buildingApiAddress(params.bbl));
    return answer && { ...answer, data: withoutPrivateNames(answer.data) };
  },
  head: ({ loaderData }) =>
    loaderData ? headOf(loaderData.data) : pageHead({ title: "Building", isHiddenFromSearch: true }),
  pendingComponent: () => <WaitingPage currentHref="/" label="Looking for the building" />,
  component: BuildingRoute,
});

function BuildingRoute() {
  const { bbl } = Route.useParams();
  // The key starts afresh for another building, instead of showing the last one's details under a new address.
  return <BuildingPage key={bbl} bbl={bbl} firstAnswer={Route.useLoaderData()} />;
}
