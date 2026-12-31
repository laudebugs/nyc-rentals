import { useMemo, useState } from "react";
import { BackLink } from "../../components/BackLink";
import { Button } from "../../components/Button";
import { FactList } from "../../components/FactList";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { PageHead } from "../../components/PageHead";
import type { ApplicationPolicyItem, ManagerDetailResponse, ManagerSummary } from "../../shared/types";
import { AppPage } from "../components/AppPage";
import { PinMap, type PlacedPin } from "../components/PinMap";
import type { MapView } from "../explorer/search";
import { writeMapView } from "../explorer/search";
import { formatAddress } from "../lib/address";
import { phoneHref } from "../lib/phone";
import { useJson } from "../lib/useJson";

const WHOLE_CITY: MapView = { latitude: 40.73, longitude: -73.93, zoom: 10 };
const CLOSE_ZOOM = 16;

type ManagedBuilding = ManagerDetailResponse["buildings"][number];

const buildingCount = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "building" : "buildings"}`;

function ContactLinks({ leasingPhone, leasingEmail, leasingUrl }: ApplicationPolicyItem) {
  return (
    <>
      {leasingPhone && <Link href={phoneHref(leasingPhone)}>{leasingPhone}</Link>}
      {leasingEmail && <Link href={`mailto:${leasingEmail}`}>{leasingEmail}</Link>}
      {leasingUrl && <Link href={leasingUrl}>Leasing site</Link>}
    </>
  );
}

function ManagerRow({ manager, mostBuildings }: { manager: ManagerSummary; mostBuildings: number }) {
  const { slug, entityName, buildingsCount } = manager;
  return (
    <li className="building-row manager-row">
      <Link href={`/managers/${slug}`} className="name">
        {entityName}
      </Link>
      <span className="manager-contact">
        <ContactLinks {...manager} />
      </span>
      <span className="manager-size">
        <span className="num strong">{buildingsCount || "Not known"}</span>
        <span className="size-bar" aria-hidden="true">
          <span style={{ width: `${(100 * buildingsCount) / mostBuildings}%` }} />
        </span>
      </span>
    </li>
  );
}

/** Every manager that rents its homes itself. */
export function ManagersPage() {
  const { data, hasFailed, retry } = useJson<{ managers: ManagerSummary[] }>("/api/managers");
  const managers = useMemo(
    () => [...(data?.managers ?? [])].sort((one, other) => other.buildingsCount - one.buildingsCount),
    [data],
  );
  const mostBuildings = Math.max(1, managers[0]?.buildingsCount ?? 1);
  return (
    <AppPage currentHref="/managers" className="managers">
      <PageHead
        title={data ? `${managers.length} managers that rent direct` : "Managers that rent direct"}
        summary="They lease some or all of their homes themselves, so you can write or call without a broker."
      />
      {hasFailed && (
        <Notice
          kind="error"
          title="The managers did not load"
          actions={<Button onClick={retry}>Load them again</Button>}
        >
          Check your connection, then try again.
        </Notice>
      )}
      {!data && !hasFailed && <LoadingRows label="Looking for managers" count={5} />}
      {data && (
        <>
          <div className="manager-row manager-head" aria-hidden="true">
            <span>Manager</span>
            <span>Contact</span>
            <span>Buildings in city records</span>
          </div>
          <ul className="building-rows">
            {managers.map((manager) => (
              <ManagerRow key={manager.slug} manager={manager} mostBuildings={mostBuildings} />
            ))}
          </ul>
          <p className="note">
            Contacts and policies come from each company’s own site. Building counts come from the city’s housing
            registrations, which can name a company in ways we do not match.
          </p>
        </>
      )}
    </AppPage>
  );
}

function policyFacts(manager: ApplicationPolicyItem) {
  return [
    { label: "Income needed", value: manager.incomeMultiple },
    { label: "Guarantors", value: manager.guarantorPolicy },
    { label: "Application fee", value: manager.applicationFee },
    { label: "Pets", value: manager.petPolicy },
    { label: "Documents", value: manager.requiredDocs.join(", ") || null },
  ];
}

function ManagedBuildingRow({ building, isChosen }: { building: ManagedBuilding; isChosen: boolean }) {
  const { bbl, address, borough, unitsRes, portalUrl, latitude, longitude } = building;
  const at = latitude !== null && longitude !== null && writeMapView({ latitude, longitude, zoom: CLOSE_ZOOM });
  return (
    <li id={`managed-${bbl}`} className={isChosen ? "building-row area-row chosen" : "building-row area-row"}>
      <span>
        {at ? (
          <Link href={`/?${new URLSearchParams({ at, building: bbl })}`} className="name">
            {formatAddress(address)}
          </Link>
        ) : (
          <span className="name">{formatAddress(address)}</span>
        )}
        <span className="note">
          {borough}. {unitsRes.toLocaleString("en-US")} {unitsRes === 1 ? "home" : "homes"}
        </span>
      </span>
      {portalUrl && <Link href={portalUrl}>Leasing page</Link>}
    </li>
  );
}

/** One manager: how to reach them, what they ask for, and all their buildings on the map. */
export function ManagerPage({ slug }: { slug: string }) {
  const { data, hasFailed, retry } = useJson<ManagerDetailResponse>(`/api/managers/${encodeURIComponent(slug)}`);
  const [chosenBbl, setChosenBbl] = useState<string>();
  const buildings = data?.buildings;
  const points = useMemo(
    () =>
      (buildings ?? []).flatMap(({ bbl, address, latitude, longitude }) =>
        latitude === null || longitude === null ? [] : { bbl, address, latitude, longitude },
      ),
    [buildings],
  );
  const pins = points.map(
    ({ bbl, address, latitude, longitude }): PlacedPin => ({
      id: bbl,
      latitude,
      longitude,
      pin: { kind: "building", isChosen: bbl === chosenBbl },
      label: formatAddress(address),
      onPress: () => {
        setChosenBbl(bbl);
        document.getElementById(`managed-${bbl}`)?.scrollIntoView({ block: "center" });
      },
    }),
  );
  return (
    <AppPage currentHref="/managers" className="managers">
      <PageHead
        title={data?.manager.entityName ?? "Manager"}
        summary={data ? `Rents direct. ${buildingCount(data.buildings.length)} found.` : undefined}
        breadcrumbs={<BackLink href="/managers">All managers</BackLink>}
      />
      {hasFailed && (
        <Notice kind="error" title="This manager did not load" actions={<Button onClick={retry}>Load it again</Button>}>
          The link may name a manager we do not have.
        </Notice>
      )}
      {!data && !hasFailed && <LoadingRows label="Looking for the manager" count={4} />}
      {data && (
        <div className="page-split">
          <div>
            <p className="manager-contact">
              <ContactLinks {...data.manager} />
            </p>
            <h2>What they ask for</h2>
            <FactList facts={policyFacts(data.manager)} />
            <p className="note">
              From <Link href={data.manager.policySourceUrl ?? data.manager.sourceUrl}>the company’s own site</Link>
            </p>
            <h2>Their buildings</h2>
            {data.buildings.length === 0 && (
              <p>City records do not name this company in a way we can match, so we have no buildings to show.</p>
            )}
            <ul className="building-rows">
              {data.buildings.map((building) => (
                <ManagedBuildingRow key={building.bbl} building={building} isChosen={building.bbl === chosenBbl} />
              ))}
            </ul>
          </div>
          <aside>
            <PinMap
              label={`Map of the buildings ${data.manager.entityName} runs. The list holds the same ones`}
              pins={pins}
              startView={WHOLE_CITY}
              fitTo={points}
            />
          </aside>
        </div>
      )}
    </AppPage>
  );
}
