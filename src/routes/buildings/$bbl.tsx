import { createFileRoute } from "@tanstack/react-router";
import type { BuildingDetailResponse } from "../../shared/types";
import { formatAddress } from "../../web/lib/address";
import { readPageData } from "../../web/lib/read-page-data";
import { BuildingPage } from "../../web/pages/BuildingPage";
import { WaitingPage } from "../../web/pages/WaitingPage";
import { buildingTitle, describeBuilding } from "../../web/seo/describe";
import { pageHead } from "../../web/seo/page-head";
import { withoutPrivateNames } from "../../web/seo/public-building";
import { breadcrumbs, buildingData } from "../../web/seo/structured-data";

function headOf(detail: BuildingDetailResponse) {
  const path = `/buildings/${detail.building.bbl}`;
  return pageHead({
    title: buildingTitle(detail),
    description: describeBuilding(detail),
    path,
    structuredData: [
      buildingData(detail),
      breadcrumbs([
        { name: "Buildings", path: "/" },
        { name: formatAddress(detail.building.address), path },
      ]),
    ],
  });
}

export const Route = createFileRoute("/buildings/$bbl")({
  loader: async ({ params }) => {
    const first = await readPageData<BuildingDetailResponse>(`/api/buildings/${encodeURIComponent(params.bbl)}`);
    return first && { ...first, data: withoutPrivateNames(first.data) };
  },
  head: ({ loaderData }) => (loaderData ? headOf(loaderData.data) : pageHead({ title: "Building", isPrivate: true })),
  pendingMs: 0,
  pendingComponent: () => <WaitingPage currentHref="/" label="Looking for the building" />,
  component: BuildingRoute,
});

function BuildingRoute() {
  const { bbl } = Route.useParams();
  // The key starts afresh for another building, instead of showing the last one's details under a new address.
  return <BuildingPage key={bbl} bbl={bbl} first={Route.useLoaderData()} />;
}
