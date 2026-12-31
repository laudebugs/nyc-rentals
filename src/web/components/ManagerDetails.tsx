import { useMemo, useState } from "react";
import { FactList } from "../../components/FactList";
import { Link } from "../../components/Link";
import type { ApplicationPolicyItem, ManagerDetailResponse } from "../../shared/types";
import { type MapView, writeMapView } from "../explorer/search";
import { formatAddress } from "../lib/address";
import { TermNote } from "../terms/TermNote";
import { RENTING_TERMS } from "../terms/terms";
import { ContactLinks } from "./ContactLinks";
import { PinMap, type PlacedPin } from "./PinMap";

const WHOLE_CITY: MapView = { latitude: 40.73, longitude: -73.93, zoom: 10 };
const CLOSE_ZOOM = 16;

type ManagedBuilding = ManagerDetailResponse["buildings"][number];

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

interface ManagerDetailsProps {
  detail: ManagerDetailResponse;
  /** Shows only the buildings there. */
  borough?: string;
  /** The level below the heading that names the manager. */
  headingLevel: 2 | 3;
}

/** How to reach a manager, what they ask for and their buildings, with the map beside it. */
export function ManagerDetails({ detail, borough, headingLevel }: ManagerDetailsProps) {
  const { manager } = detail;
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const [chosenBbl, setChosenBbl] = useState<string>();
  const buildings = useMemo(
    () => detail.buildings.filter((building) => !borough || building.borough === borough),
    [detail, borough],
  );
  const points = useMemo(
    () =>
      buildings.flatMap(({ bbl, address, latitude, longitude }) =>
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
    <div className="page-split">
      <div className="manager-facts">
        <ContactLinks {...manager} />
        <div className="label-row">
          <Heading>What they ask for</Heading>
          <TermNote about="Guarantors" terms={[RENTING_TERMS.guarantor]} />
        </div>
        <div className="policy-facts">
          <FactList facts={policyFacts(manager)} />
        </div>
        <p className="note">
          From <Link href={manager.policySourceUrl ?? manager.sourceUrl}>the company’s own site</Link>
        </p>
        <Heading>{borough ? `Their buildings in ${borough}` : "Their buildings"}</Heading>
        {buildings.length === 0 && (
          <p>City records do not name this company in a way we can match, so we have no buildings to show.</p>
        )}
        <ul className="building-rows">
          {buildings.map((building) => (
            <ManagedBuildingRow key={building.bbl} building={building} isChosen={building.bbl === chosenBbl} />
          ))}
        </ul>
      </div>
      <aside>
        <PinMap
          label={`Map of the buildings ${manager.entityName} runs. The list holds the same ones`}
          pins={pins}
          startView={WHOLE_CITY}
          target={points}
        />
      </aside>
    </div>
  );
}
