import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "../../components/Button";
import { CheckList } from "../../components/CheckList";
import { FactList } from "../../components/FactList";
import { FactStrip } from "../../components/FactStrip";
import { Link } from "../../components/Link";
import { LoadingRows } from "../../components/LoadingRows";
import { Notice } from "../../components/Notice";
import { SectionHead } from "../../components/SectionHead";
import { StopList } from "../../components/StopList";
import { signsOf } from "../../lib/subway";
import type { BuildingDetailResponse, NearestTransitItem } from "../../shared/types";
import { checksBeforeApplying, cityPages, recordFacts, signalFacts } from "../building/checks";
import {
  applicationFacts,
  describeAccess,
  financedHomes,
  isPublicHousing,
  ownershipOf,
  programsOf,
  TIER_WORDS,
} from "../building/facts";
import { otherStreets } from "../building/inquiry";
import { formatAddress, formatCapitals } from "../lib/address";
import { countOf } from "../lib/count";
import { todayInNewYork } from "../lib/today";
import { useJson } from "../lib/useJson";
import { TermNote } from "../terms/TermNote";
import { TermTag } from "../terms/TermTag";
import { OWNERSHIP_TERMS, RENTING_TERMS } from "../terms/terms";
import { BuildingContact } from "./BuildingContact";
import { BuildingHomes } from "./BuildingHomes";
import { BuildingRents } from "./BuildingRents";
import { SaveBuilding } from "./SaveBuilding";

const OTHER_TRANSIT: Readonly<Record<string, string>> = {
  bus: "Bus",
  ferry: "Ferry",
  rail: "Train",
  citibike: "Citi Bike",
};

type DetailProps = { detail: BuildingDetailResponse };

function BuildingHead({ detail }: DetailProps) {
  const { building, freshness, applicationPolicy } = detail;
  const ownership = ownershipOf(building);
  const ownershipTerm = OWNERSHIP_TERMS[ownership];
  const programs = programsOf(detail, todayInNewYork());
  const amenities = freshness?.amenities ?? [];
  const alsoListedAs = otherStreets(formatAddress(building.address), detail.listings);
  return (
    <>
      <p className="soft">
        {building.borough} {building.zipcode}. {describeAccess(building)}
      </p>
      {alsoListedAs.length > 0 && <p className="soft">Also listed as {alsoListedAs.join(", ")}</p>}
      <div className="building-tags">
        <TermTag term={ownershipTerm} kind="framed" />
        {programs.map((term) => (
          <TermTag key={term.label} term={term} />
        ))}
        <TermNote about="The tags of this building" terms={[ownershipTerm, ...programs]} />
      </div>
      {ownership !== "Rental building" && (
        <p className="note">
          Most homes in a {ownership.toLowerCase()} have their own owner, and a board may approve you.
        </p>
      )}
      <SaveBuilding building={{ ...building, address: formatAddress(building.address) }} />
      {amenities.length > 0 && <p>{amenities.map(formatCapitals).join(", ")}</p>}
      {applicationPolicy?.accessibilityUrl && (
        <Link href={applicationPolicy.accessibilityUrl}>The manager’s accessibility page</Link>
      )}
    </>
  );
}

function GettingThere({ stops }: { stops: readonly NearestTransitItem[] }) {
  if (stops.length === 0) return null;
  const subway = stops.filter(({ mode }) => mode === "subway");
  const others = stops.filter(({ mode }) => mode !== "subway");
  return (
    <section>
      <SectionHead title="Walk to the train" />
      <StopList
        stops={subway.map(({ stopId, stopName, lines, walkMinutes }) => ({
          id: stopId,
          name: stopName,
          lines: signsOf(lines),
          walkMinutes,
        }))}
      />
      <FactList
        facts={others.map(({ mode, stopName, walkMinutes }) => ({
          label: `${OTHER_TRANSIT[mode] ?? "Stop"}: ${stopName}`,
          value: `${walkMinutes} min`,
        }))}
      />
    </section>
  );
}

function BeforeApplying({ detail }: DetailProps) {
  const { building, applicationPolicy, freshness } = detail;
  const policySource = applicationPolicy?.policySourceUrl ?? applicationPolicy?.sourceUrl;
  return (
    <>
      {!isPublicHousing(detail) && (
        <section className="policy-facts">
          <SectionHead title="What they ask for">
            <TermNote about="Guarantor" terms={[RENTING_TERMS.guarantor]} />
          </SectionHead>
          <FactList facts={applicationFacts(detail)} />
          {policySource && (
            <p className="note">
              From <Link href={policySource}>the company’s own site</Link>
            </p>
          )}
        </section>
      )}
      <section>
        <SectionHead title="Check before you apply" />
        <CheckList checks={checksBeforeApplying(detail)} />
        <ul className="plain-list city-pages">
          {cityPages(building).map(({ label, href }) => (
            <li key={href}>
              <Link href={href}>{label}</Link>
            </li>
          ))}
          {freshness?.dpsDocUrl && (
            <li>
              <Link href={freshness.dpsDocUrl}>The state’s submetering case</Link>
            </li>
          )}
        </ul>
      </section>
    </>
  );
}

function BuildingRecord({ record, signals }: Pick<BuildingDetailResponse, "record" | "signals">) {
  return (
    <section>
      <SectionHead title="The building’s record" />
      {record ? (
        <FactList facts={recordFacts(record)} />
      ) : (
        <p>
          We have not copied the city’s list of violations and complaints for this building yet. The city pages above
          have it.
        </p>
      )}
      {signals && <FactList facts={signalFacts(signals)} />}
    </section>
  );
}

const PORTFOLIO_NAMES: Readonly<Record<string, string>> = { owner: "Owner", agent: "Manager" };

function OwnerAndManager({ detail }: DetailProps) {
  const { building, entities } = detail;
  const portfolios = entities.filter(({ role, isMortgageServicer }) => PORTFOLIO_NAMES[role] && !isMortgageServicer);
  return (
    <section>
      <SectionHead title="Owner and manager" />
      <FactList
        facts={[
          { label: "Size of the owner", value: TIER_WORDS[building.ownerTier] ?? null },
          // The size on file would be the loan company's.
          ...(building.isMortgageServicer
            ? []
            : [{ label: "Size of the manager", value: TIER_WORDS[building.agentTier] ?? null }]),
          ...portfolios.map(({ role, displayName, entityClass, buildingsCount, unitsCount }) => ({
            label: PORTFOLIO_NAMES[role] ?? role,
            value: entityClass === "person" ? "Name not shown" : formatCapitals(displayName),
            note: `${countOf(buildingsCount, "building", "buildings")} and ${countOf(unitsCount, "home", "homes")} under this name`,
          })),
        ]}
      />
      <p className="note">Many landlords use a new company for each building, so the true size may be larger.</p>
    </section>
  );
}

function BuildingDetails({ detail }: DetailProps) {
  const { building, listings, nearestTransit, record, signals } = detail;
  const inquiryRef = useRef<HTMLDivElement>(null);
  const [isWriting, setIsWriting] = useState(false);
  const [homeKey, setHomeKey] = useState<string | null>(null);
  const writeAbout = (listingKey: string | null) => {
    // The form has to be on the page before the focus can scroll to it.
    flushSync(() => {
      setHomeKey(listingKey);
      setIsWriting(true);
    });
    inquiryRef.current?.focus();
  };
  const financed = financedHomes(detail);
  return (
    <>
      <BuildingHead detail={detail} />
      <BuildingContact
        detail={detail}
        isWriting={isWriting}
        onStartWriting={() => writeAbout(null)}
        homeKey={homeKey}
        onHomeChange={setHomeKey}
        inquiryRef={inquiryRef}
      />
      <FactStrip
        facts={[
          { label: "Homes", value: building.unitsRes.toLocaleString("en-US") },
          { label: "To rent", value: String(listings.length) },
          { label: "Built", value: building.yearBuilt ? String(building.yearBuilt) : null },
          { label: "Floors", value: building.numFloors === null ? null : String(building.numFloors) },
        ]}
      />
      <BuildingHomes detail={detail} onAsk={writeAbout} />
      <GettingThere stops={nearestTransit} />
      <BeforeApplying detail={detail} />
      <BuildingRecord record={record} signals={signals} />
      {!isPublicHousing(detail) && <BuildingRents detail={detail} />}
      {financed.length > 0 && (
        <section>
          <SectionHead title="Homes with income limits" />
          <FactList facts={financed} />
          <p className="note">Counted when the city paid towards them. Nothing says that one is free now.</p>
        </section>
      )}
      <OwnerAndManager detail={detail} />
    </>
  );
}

interface BuildingDrawerProps {
  bbl: string;
  /** On a phone, whether the list side shows instead of the map. A wide screen shows both and does not use this. */
  isListView: boolean;
  /** False for a building that the link itself named, when nobody has pressed anything yet. */
  takesFocus: boolean;
  backWords: string;
  onClose: () => void;
}

const isTextField = (target: EventTarget) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/** Everything about one building. It takes the place of the list, so the map stays in use beside it. */
export function BuildingDrawer({ bbl, isListView, takesFocus, backWords, onClose }: BuildingDrawerProps) {
  const { data, isLoading, hasFailed, isMissing, retry } = useJson<BuildingDetailResponse>(`/api/buildings/${bbl}`);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a phone the heading takes the focus only once it shows.
  useEffect(() => {
    if (takesFocus) headingRef.current?.focus();
  }, [isListView, takesFocus]);
  const address = !isLoading && !hasFailed && data ? formatAddress(data.building.address) : "Building";
  return (
    <section
      className="building-drawer"
      aria-label="Building details"
      onKeyDown={(event) => {
        // In a text field Escape would throw away the message being written.
        if (event.key === "Escape" && !isTextField(event.target)) onClose();
      }}
    >
      <Button kind="text" icon="back" onClick={onClose}>
        {backWords}
      </Button>
      <h2 ref={headingRef} tabIndex={-1}>
        {isMissing ? "No such building" : address}
      </h2>
      {isLoading && <LoadingRows label="Looking for the building" count={4} />}
      {isMissing && <p>We have no building at this link. Search for its address instead.</p>}
      {hasFailed && !isMissing && (
        <Notice
          kind="error"
          title="This building did not load"
          actions={<Button onClick={retry}>Load it again</Button>}
        >
          Check your connection, then try again.
        </Notice>
      )}
      {!isLoading && !hasFailed && data && <BuildingDetails detail={data} />}
    </section>
  );
}
