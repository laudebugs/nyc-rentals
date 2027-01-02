import { useMemo } from "react";
import { BackLink } from "../../components/BackLink";
import { Button } from "../../components/Button";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import { formatAddress } from "../../lib/address";
import type { BuildingDetailResponse } from "../../shared/types";
import { AppPage } from "../components/AppPage";
import { BuildingDetails } from "../components/BuildingDetails";
import { PinMap, type PlacedPin } from "../components/PinMap";
import { writeMapView } from "../explorer/search";
import { buildingApiAddress } from "../lib/api-addresses";
import { type FirstAnswer, useJson } from "../lib/useJson";
import { withoutPrivateNames } from "../seo/public-building";
import { NotFoundPage } from "./NotFoundPage";

const CLOSE_ZOOM = 16;

function BuildingPlace({ building }: { building: BuildingDetailResponse["building"] }) {
  const { bbl, latitude, longitude } = building;
  const address = formatAddress(building.address);
  if (latitude === null || longitude === null) return null;
  const view = { latitude, longitude, zoom: CLOSE_ZOOM };
  const pins: PlacedPin[] = [
    { id: bbl, latitude, longitude, pin: { kind: "building", isChosen: true }, label: address },
  ];
  return (
    <aside>
      <PinMap label={`Map of ${address}`} pins={pins} startView={view} />
      <p>
        <Link href={`/?${new URLSearchParams({ at: writeMapView(view), building: bbl })}`}>
          See the buildings around it
        </Link>
      </p>
    </aside>
  );
}

interface BuildingPageProps {
  bbl: string;
  firstAnswer: FirstAnswer<BuildingDetailResponse> | null;
}

/** One building on a page of its own, for a link to share and for search engines to find. */
export function BuildingPage({ bbl, firstAnswer }: BuildingPageProps) {
  const { data, hasFailed, isMissing, retry } = useJson<BuildingDetailResponse>(buildingApiAddress(bbl), firstAnswer);
  // The route did this to the first answer. An answer that the browser asks for later needs it too.
  const detail = useMemo(() => data && withoutPrivateNames(data), [data]);
  if (isMissing) return <NotFoundPage />;
  return (
    <AppPage currentHref="/">
      <PageHead
        title={detail ? formatAddress(detail.building.address) : "Building"}
        breadcrumbs={<BackLink href="/">Search buildings</BackLink>}
      />
      {hasFailed && (
        <Notice
          kind="error"
          title="This building did not load"
          actions={<Button onClick={retry}>Load it again</Button>}
        >
          Check your connection, then try again.
        </Notice>
      )}
      {!detail && !hasFailed && <LoadingRows label="Looking for the building" count={4} />}
      {detail && (
        <div className="page-split">
          <div className="building-drawer">
            <h2 className="sr">About this building</h2>
            <BuildingDetails detail={detail} />
          </div>
          <BuildingPlace building={detail.building} />
        </div>
      )}
    </AppPage>
  );
}
