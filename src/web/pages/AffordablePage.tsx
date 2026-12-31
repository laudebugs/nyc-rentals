import { useMemo, useState } from "react";
import { Chips } from "../../components/Chips";
import { Link } from "../../components/Link";
import { PageHead } from "../../components/PageHead";
import { Tag } from "../../components/Tag";
import { formatDay } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import { formatSpan } from "../../lib/span";
import type { AffordableOpportunityItem, AffordableResponse } from "../../shared/types";
import { type AffordableSearch, affordableQuery } from "../affordable/search";
import { AppPage } from "../components/AppPage";
import { ContactLinks } from "../components/ContactLinks";
import { AmountFilter, BedsFilter, BoroughFilter } from "../components/filter-fields";
import { PinKey, type PinMeaning } from "../components/PinKey";
import { PinMap, type PlacedPin } from "../components/PinMap";
import { ResultState } from "../components/ResultState";
import { formatBeds, type MapView } from "../explorer/search";
import { formatAddress } from "../lib/address";
import { useClearableFilters } from "../lib/useClearableFilters";
import { useJson } from "../lib/useJson";
import type { MapPoint } from "../map/usePinPositions";

const WHOLE_CITY: MapView = { latitude: 40.73, longitude: -73.93, zoom: 9.6 };
/** More than the city has had open at once. */
const MOST_BUILDINGS = 200;
/** Closer than this the rents have room beside each other. */
const RENTS_ZOOM = 12;
const RENT_PINS: readonly PinMeaning[] = [
  { pin: { kind: "rent", rent: 1300 }, meaning: "Open now, with its lowest rent" },
  { pin: { kind: "rent", rent: 1300, notOpenYet: true }, meaning: "Waiting list only" },
];
const DOT_PINS: readonly PinMeaning[] = [
  { pin: { kind: "home" }, meaning: "Open now" },
  { pin: { kind: "home", notOpenYet: true }, meaning: "Waiting list only" },
];
const YES_NO = [
  { value: "open", label: "Open now" },
  { value: "adapted", label: "Adapted homes" },
  { value: "anyAge", label: "No age limit" },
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

function StatusTag({ opportunity }: { opportunity: AffordableOpportunityItem }) {
  const { lotteryEndDate, openNow, waitingList } = opportunity;
  if (lotteryEndDate) return <Tag kind="accent">Lottery, apply by {formatDay(lotteryEndDate)}</Tag>;
  if (!openNow) return <Tag>Waiting list only</Tag>;
  return <Tag kind="ok">{waitingList ? "Open now and waiting list" : "Open now"}</Tag>;
}

function OpportunityRow({ opportunity, isChosen }: { opportunity: AffordableOpportunityItem; isChosen: boolean }) {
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
        {limits.length > 0 && <span className="strong">{limits.join(". ")}</span>}
        {(applyPhone || applyEmail) && (
          <ContactLinks leasingPhone={applyPhone} leasingEmail={applyEmail} leasingUrl={null} />
        )}
      </span>
      <span>{sizeWords(bedSizes)}</span>
      <span>
        <span className="strong num">
          {rentMin === null ? "Rent depends on income" : formatSpan(rentMin, rentMax, formatUsd)}
        </span>
        <span className="note num">{incomeWords(opportunity) ?? "Income limits are on the lottery's page"}</span>
      </span>
      <StatusTag opportunity={opportunity} />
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
  search: AffordableSearch;
  onChange: (change: AffordableSearch) => void;
  onClear: () => void;
}

function AffordableFilters({ search, onChange }: Omit<AffordablePageProps, "onClear">) {
  return (
    <section className="affordable-filters" aria-label="Filters">
      <BoroughFilter hasVisibleLabel value={search.borough} onChange={(borough) => onChange({ borough })} />
      <AmountFilter
        label="Household income"
        per="year"
        value={search.income}
        onChange={(income) => onChange({ income })}
      />
      <BedsFilter value={search.beds} onChange={(beds) => onChange({ beds })} />
      <Chips
        label="Only buildings with"
        choices={YES_NO}
        values={YES_NO.map(({ value }) => value).filter((key) => search[key])}
        onChange={(keys) =>
          onChange(Object.fromEntries(YES_NO.map(({ value }) => [value, keys.includes(value) || undefined])))
        }
      />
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

/** The points of the buildings in the answer. They stay the same until the next answer, so only that moves the map. */
const pointsOf = (opportunities: readonly AffordableOpportunityItem[]): readonly MapPoint[] =>
  opportunities.flatMap(({ latitude, longitude }) =>
    latitude === null || longitude === null ? [] : { latitude, longitude },
  );

export function AffordablePage({ search, onChange, onClear }: AffordablePageProps) {
  const { clearCount, change, clear } = useClearableFilters(onChange, onClear);
  const [hasRoomForRents, setHasRoomForRents] = useState(false);
  const { data, isLoading, hasFailed, retry } = useJson<AffordableResponse>(
    `/api/affordable?${affordableQuery(search)}&limit=${MOST_BUILDINGS}`,
  );
  const [chosenId, setChosenId] = useState<string>();
  const pins = useMemo(
    () =>
      placePins(data?.opportunities ?? [], hasRoomForRents, (id) => {
        setChosenId(id);
        document.getElementById(id)?.scrollIntoView({ block: "center" });
      }),
    [data, hasRoomForRents],
  );
  const points = useMemo(() => pointsOf(data?.opportunities ?? []), [data]);
  const total = data?.total;
  const unplaced = (data?.opportunities.length ?? 0) - pins.length;
  return (
    <AppPage currentHref="/affordable" className="affordable">
      <PageHead
        title={
          total === undefined ? "Affordable buildings" : `${total} affordable ${total === 1 ? "building" : "buildings"}`
        }
        summary="These homes go to people whose income is within a set range. Applying to any of them is free."
      />
      <p className="sr" role="status">
        {data && !isLoading ? `${data.total} buildings` : ""}
      </p>
      <AffordableFilters key={clearCount} search={search} onChange={change} />
      <div className="page-split">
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
            {data?.opportunities.map((opportunity) => (
              <OpportunityRow
                key={opportunity.pathwayId}
                opportunity={opportunity}
                isChosen={opportunity.pathwayId === chosenId}
              />
            ))}
          </ul>
        </ResultState>
        <aside>
          <PinMap
            label="Map of affordable buildings. The list holds the same ones"
            pins={pins}
            startView={WHOLE_CITY}
            target={points}
            onRest={({ view }) => setHasRoomForRents(view.zoom >= RENTS_ZOOM)}
          />
          <div className="map-foot">
            <PinKey entries={hasRoomForRents ? RENT_PINS : DOT_PINS} />
            {unplaced > 0 && (
              <p className="note">
                {unplaced} {unplaced === 1 ? "building has" : "buildings have"} no point on the map. The list has them.
              </p>
            )}
          </div>
        </aside>
        <aside className="below-map">
          <OtherPrograms />
          <p className="note">
            From the{" "}
            <Link href="https://www.nychdc.com/find-re-rentals">NYC Housing Development Corporation’s notices</Link> and
            the <Link href="https://data.cityofnewyork.us/d/nibs-na6y">city’s lottery data</Link>. Confirm rents and
            limits in the notice before you apply.
          </p>
        </aside>
      </div>
    </AppPage>
  );
}
