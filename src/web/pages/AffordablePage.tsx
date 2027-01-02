import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/Button";
import { Chips } from "../../components/Chips";
import { Link } from "../../components/Link";
import { PageHead } from "../../components/PageHead";
import { Tag } from "../../components/Tag";
import { formatAddress } from "../../lib/address";
import { formatBeds } from "../../lib/beds";
import { formatDay } from "../../lib/days";
import { formatMiles, milesBetween } from "../../lib/distance";
import { formatUsd } from "../../lib/money";
import { formatSpan } from "../../lib/span";
import type { HouseholdNeed } from "../../shared/affordable-fit";
import type { AffordableOpportunityItem, AffordableResponse } from "../../shared/types";
import { affordableFilters, nameOfAffordable } from "../account/alert-names";
import { affordablePlaces } from "../account/alert-places";
import { type AffordableSearch, affordableApiAddress, needOf } from "../affordable/search";
import { AlertOffer } from "../components/AlertOffer";
import { AppPage } from "../components/AppPage";
import { ContactLinks } from "../components/ContactLinks";
import { AmountFilter, BedsFilter, BoroughFilter, HouseholdFilter } from "../components/filter-fields";
import { FitLine, OpportunityDetails } from "../components/OpportunityDetails";
import { PinKey, type PinMeaning } from "../components/PinKey";
import { PinMap, type PlacedPin } from "../components/PinMap";
import { PlaceField } from "../components/PlaceField";
import { ResultState } from "../components/ResultState";
import type { MapView } from "../explorer/search";
import { useClearableFilters } from "../lib/useClearableFilters";
import { type HereState, useHere } from "../lib/useHere";
import { type FirstAnswer, useJson } from "../lib/useJson";
import type { MapPoint } from "../map/usePinPositions";
import { TermNote } from "../terms/TermNote";
import { TermTag } from "../terms/TermTag";
import { OPENING_TERMS } from "../terms/terms";

const WHOLE_CITY: MapView = { latitude: 40.73, longitude: -73.93, zoom: 9.6 };
/** Closer than this the rents have room beside each other. */
const RENTS_ZOOM = 12;
/** With a place to measure from, the map shows it and this many of the nearest buildings. */
const NEAREST_SHOWN = 4;
const RENT_PINS: readonly PinMeaning[] = [
  { pin: { kind: "rent", rent: 1300 }, meaning: "Open now, with its lowest rent" },
  { pin: { kind: "rent", rent: 1300, notOpenYet: true }, meaning: "Waiting list only" },
];
const DOT_PINS: readonly PinMeaning[] = [
  { pin: { kind: "home" }, meaning: "Open now" },
  { pin: { kind: "home", notOpenYet: true }, meaning: "Waiting list only" },
];
const YES_NO = [
  { value: "open", label: OPENING_TERMS.openNow.label, icon: OPENING_TERMS.openNow.icon },
  { value: "adapted", label: OPENING_TERMS.adapted.label, icon: OPENING_TERMS.adapted.icon },
  { value: "anyAge", label: OPENING_TERMS.anyAge.label, icon: OPENING_TERMS.anyAge.icon },
] as const;

const nameOf = ({ projectName, addressRaw }: AffordableOpportunityItem) => projectName ?? formatAddress(addressRaw);

function sizeWords(sizes: readonly number[]): string {
  const [smallest] = sizes;
  return smallest === undefined ? "Sizes not stated" : formatSpan(smallest, sizes.at(-1) ?? null, formatBeds);
}

function incomeWords({ incomeMin, incomeMax }: AffordableOpportunityItem): string | null {
  if (incomeMin !== null) return `Income ${formatSpan(incomeMin, incomeMax, formatUsd)}`;
  return incomeMax === null ? null : `Income up to ${formatUsd(incomeMax)}`;
}

/** The city gives no rents for a lottery, which does not mean that they follow from the income. */
const rentlessWords = ({ pathwayKind }: AffordableOpportunityItem): string =>
  pathwayKind === "open-lottery" ? "Rents are on the lottery’s page" : "Rent not stated";

function StatusTag({ opportunity }: { opportunity: AffordableOpportunityItem }) {
  const { lotteryEndDate, openNow, waitingList } = opportunity;
  if (lotteryEndDate) {
    return (
      <Tag kind="accent" icon={OPENING_TERMS.lottery.icon}>
        Lottery, apply by {formatDay(lotteryEndDate)}
      </Tag>
    );
  }
  if (!openNow) return <TermTag term={OPENING_TERMS.waitingList} />;
  return <Tag kind="ok">{waitingList ? "Open now and waiting list" : "Open now"}</Tag>;
}

interface OpportunityRowProps {
  opportunity: AffordableOpportunityItem;
  isChosen: boolean;
  /** From the place the person gave, once they gave one. */
  miles: number | null;
  need: HouseholdNeed;
}

function OpportunityRow({ opportunity, isChosen, miles, need }: OpportunityRowProps) {
  const { addressRaw, borough, bedSizes, rentMin, rentMax, minAge, reservedFor, adaptedFor } = opportunity;
  const { applyPhone, applyEmail, lotteryUrl, sourceUrl, pathwayId } = opportunity;
  const page = lotteryUrl ?? sourceUrl;
  const limits = [
    minAge !== null && `Age ${minAge} or older`,
    reservedFor && `Only homes adapted for ${reservedFor}`,
    !reservedFor && adaptedFor && `Some homes adapted for ${adaptedFor}`,
  ].filter(Boolean);
  return (
    <li id={pathwayId} className={isChosen ? "building-row opportunity chosen" : "building-row opportunity"}>
      <span>
        {page ? (
          <Link href={page} className="name">
            {nameOf(opportunity)}
          </Link>
        ) : (
          <span className="name">{nameOf(opportunity)}</span>
        )}
        <span className="note">
          {formatAddress(addressRaw)}
          {borough ? `, ${borough}` : ""}
        </span>
        {miles !== null && <span className="note">{formatMiles(miles)}</span>}
        {limits.length > 0 && <span className="strong">{limits.join(". ")}</span>}
        <FitLine opportunity={opportunity} need={need} />
        {(applyPhone || applyEmail) && (
          <ContactLinks leasingPhone={applyPhone} leasingEmail={applyEmail} leasingUrl={null} />
        )}
      </span>
      <span>{sizeWords(bedSizes)}</span>
      <span>
        <span className="strong num">
          {rentMin === null ? rentlessWords(opportunity) : formatSpan(rentMin, rentMax, formatUsd)}
        </span>
        <span className="note num">{incomeWords(opportunity)}</span>
      </span>
      <StatusTag opportunity={opportunity} />
      <OpportunityDetails opportunity={opportunity} need={need} />
    </li>
  );
}

function placePins(
  opportunities: readonly AffordableOpportunityItem[],
  hasRoomForRents: boolean,
  onChoose: (id: string) => void,
): PlacedPin[] {
  return opportunities.flatMap((opportunity) => {
    const { latitude, longitude, rentMin, openNow, pathwayId } = opportunity;
    if (latitude === null || longitude === null) return [];
    return {
      id: pathwayId,
      latitude,
      longitude,
      pin:
        rentMin === null || !hasRoomForRents
          ? { kind: "home", notOpenYet: !openNow }
          : { kind: "rent", rent: rentMin, notOpenYet: !openNow },
      label: nameOf(opportunity),
      onPress: () => onChoose(pathwayId),
    };
  });
}

interface AffordablePageProps {
  /** The list without filters, when it came with the page. */
  firstAnswer: FirstAnswer<AffordableResponse> | null;
  search: AffordableSearch;
  onChange: (change: AffordableSearch) => void;
  onClear: () => void;
}

function AffordableFilters({
  search,
  onChange,
  hereState,
}: Omit<AffordablePageProps, "firstAnswer" | "onClear"> & { hereState: HereState }) {
  return (
    <section className="affordable-filters" aria-label="Filters">
      <PlaceField label="Near" hereState={hereState} />
      <BoroughFilter hasVisibleLabel value={search.borough} onChange={(borough) => onChange({ borough })} />
      <HouseholdFilter value={search.household} onChange={(household) => onChange({ household })} />
      <AmountFilter
        label="Household income"
        per="year"
        value={search.income}
        onChange={(income) => onChange({ income })}
      />
      <BedsFilter value={search.beds} onChange={(beds) => onChange({ beds })} />
      <div className="explained-chips">
        <Chips
          label="Only buildings with"
          choices={YES_NO}
          values={YES_NO.map(({ value }) => value).filter((key) => search[key])}
          onChange={(keys) =>
            onChange(Object.fromEntries(YES_NO.map(({ value }) => [value, keys.includes(value) || undefined])))
          }
        />
        <TermNote about="How to apply" terms={Object.values(OPENING_TERMS)} />
      </div>
    </section>
  );
}

function OtherPrograms() {
  return (
    <section className="other-programs">
      <h2>Not in this list</h2>
      <h3>Mitchell-Lama</h3>
      <p>Rentals and co-ops with limits on rent and income. Each building keeps its own waiting list.</p>
      <Link href="https://www.nyc.gov/site/hpd/services-and-information/mitchell-lama-program.page">
        See open waiting lists
      </Link>
      <h3>Public housing</h3>
      <p>One application to the city’s Housing Authority. The wait is often years long.</p>
      <Link href="https://www.nyc.gov/site/nycha/eligibility/apply.page">Apply to the Housing Authority</Link>
    </section>
  );
}

interface OpportunityWithDistance {
  opportunity: AffordableOpportunityItem;
  miles: number | null;
}

/** The nearest first once there is a place to measure from. Those without a point on the map come last. */
function sortByDistance(
  opportunities: readonly AffordableOpportunityItem[],
  here: MapPoint | null,
): readonly OpportunityWithDistance[] {
  const placed = opportunities.map((opportunity) => {
    const { latitude, longitude } = opportunity;
    const hasPoint = here !== null && latitude !== null && longitude !== null;
    return { opportunity, miles: hasPoint ? milesBetween(here, { latitude, longitude }) : null };
  });
  return here ? placed.sort((one, other) => (one.miles ?? Infinity) - (other.miles ?? Infinity)) : placed;
}

/** The points of the buildings that have one. */
const pointsOf = (opportunities: readonly AffordableOpportunityItem[]): readonly MapPoint[] =>
  opportunities.flatMap(({ latitude, longitude }) =>
    latitude === null || longitude === null ? [] : { latitude, longitude },
  );

export function AffordablePage({ firstAnswer, search, onChange, onClear }: AffordablePageProps) {
  const { clearCount, change, clear } = useClearableFilters(onChange, onClear);
  const [hasRoomForRents, setHasRoomForRents] = useState(false);
  const { data, isLoading, hasFailed, retry } = useJson<AffordableResponse>(affordableApiAddress(search), firstAnswer);
  const hereState = useHere();
  const { here } = hereState;
  const [isMapLarge, setIsMapLarge] = useState(false);
  const need = needOf(search);
  const rows = useMemo(() => sortByDistance(data?.opportunities ?? [], here), [data, here]);
  const listRef = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new place puts other buildings first.
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [here]);
  const [chosenId, setChosenId] = useState<string>();
  const pins = useMemo(
    () =>
      placePins(data?.opportunities ?? [], hasRoomForRents, (id) => {
        setChosenId(id);
        document.getElementById(id)?.scrollIntoView({ block: "start" });
      }),
    [data, hasRoomForRents],
  );
  // What the map holds in view. A new value moves the map, so only a new answer or a new place may make one.
  const points = useMemo(() => {
    const shown = here ? rows.slice(0, NEAREST_SHOWN) : rows;
    return [...(here ? [here] : []), ...pointsOf(shown.map(({ opportunity }) => opportunity))];
  }, [rows, here]);
  const total = data?.total;
  const unplaced = (data?.opportunities.length ?? 0) - pins.length;
  return (
    <AppPage currentHref="/affordable" className="affordable">
      <PageHead
        title={
          total === undefined ? "Affordable buildings" : `${total} affordable ${total === 1 ? "building" : "buildings"}`
        }
        summary="These homes go to people whose income is within a set range. Applying to any of them is free."
        actions={
          <AlertOffer
            kind="affordable"
            name={nameOfAffordable(search)}
            filters={affordableFilters(search)}
            places={affordablePlaces(search)}
          />
        }
      />
      <p className="sr" role="status">
        {data && !isLoading ? `${data.total} buildings` : ""}
      </p>
      <AffordableFilters key={clearCount} search={search} onChange={change} hereState={hereState} />
      <div className="page-split" data-map={isMapLarge ? "large" : undefined}>
        <div className="affordable-list" ref={listRef}>
          <ResultState
            isLoading={isLoading}
            hasFailed={hasFailed}
            onRetry={retry}
            onClear={clear}
            count={total ?? null}
            things="affordable buildings"
            emptyText="No open lottery or re-rental passes these filters. Drop a filter to see more."
          >
            <ul className="building-rows">
              {rows.map(({ opportunity, miles }) => (
                <OpportunityRow
                  key={opportunity.pathwayId}
                  opportunity={opportunity}
                  miles={miles}
                  need={need}
                  isChosen={opportunity.pathwayId === chosenId}
                />
              ))}
            </ul>
          </ResultState>
          <OtherPrograms />
          <p className="note">
            With a household size and an income, buildings that state limits you pass come first. A lottery leaves the
            list only when your income is above its highest limit, or its homes are too small or too large for you.
            Limits follow the area median income of 2026.
          </p>
          <p className="note">
            From the{" "}
            <Link href="https://www.nychdc.com/find-re-rentals">NYC Housing Development Corporation’s notices</Link> and
            the <Link href="https://data.cityofnewyork.us/d/nibs-na6y">city’s lottery data</Link>. Confirm rents and
            limits in the notice before you apply.
          </p>
        </div>
        <aside>
          <PinMap
            label="Map of affordable buildings. The list holds the same ones"
            pins={pins}
            startView={WHOLE_CITY}
            target={points}
            hereState={hereState}
            isHereInTarget
            onRest={({ view }) => setHasRoomForRents(view.zoom >= RENTS_ZOOM)}
          />
          <div className="map-foot">
            <Button icon={isMapLarge ? "shrink" : "expand"} onClick={() => setIsMapLarge(!isMapLarge)}>
              {isMapLarge ? "Smaller map" : "Larger map"}
            </Button>
            <Button className="to-filters" icon="filter" onClick={() => window.scrollTo({ top: 0 })}>
              Filters
            </Button>
            <PinKey entries={hasRoomForRents ? RENT_PINS : DOT_PINS} />
            {unplaced > 0 && (
              <p className="note">
                {unplaced} {unplaced === 1 ? "building has" : "buildings have"} no point on the map. The list has them.
              </p>
            )}
          </div>
        </aside>
      </div>
    </AppPage>
  );
}
