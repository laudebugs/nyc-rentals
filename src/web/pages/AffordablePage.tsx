import { useMemo, useState } from "react";
import { Chips } from "../../components/Chips";
import { Link } from "../../components/Link";
import { PageHead } from "../../components/PageHead";
import { Tag } from "../../components/Tag";
import { formatDay } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import type { AffordableOpportunityItem, AffordableResponse } from "../../shared/types";
import { type AffordableSearch, affordableQuery } from "../affordable/search";
import { AppPage } from "../components/AppPage";
import { ResultState } from "../components/BuildingList";
import { AmountFilter, BedsFilter, BoroughFilter, OptionalSelect } from "../components/filter-fields";
import { PinKey, type PinMeaning } from "../components/PinKey";
import { PinMap, type PlacedPin } from "../components/PinMap";
import { formatBeds, INCOME_BANDS, type MapView } from "../explorer/search";
import { formatAddress } from "../lib/address";
import { phoneHref } from "../lib/phone";
import { useJson } from "../lib/useJson";

const WHOLE_CITY: MapView = { latitude: 40.73, longitude: -73.93, zoom: 9.6 };
/** More than the city has had open at once. */
const MOST_BUILDINGS = 200;
const PIN_MEANINGS: readonly PinMeaning[] = [
  { pin: { kind: "rent", rent: 1300 }, meaning: "Open now, with its lowest rent" },
  { pin: { kind: "rent", rent: 1300, opensLater: true }, meaning: "Waiting list only" },
];
const YES_NO = [
  { value: "open", label: "Open now" },
  { value: "adapted", label: "Adapted homes" },
] as const;

const nameOf = ({ projectName, addressRaw }: AffordableOpportunityItem) => projectName ?? formatAddress(addressRaw);

const rangeWords = (from: number, to: number | null, format: (value: number) => string) =>
  to === null || to === from ? format(from) : `${format(from)} to ${format(to)}`;

function sizeWords(sizes: readonly number[]): string {
  const [smallest] = sizes;
  return smallest === undefined ? "Sizes not stated" : rangeWords(smallest, sizes.at(-1) ?? null, formatBeds);
}

function incomeWords({ incomeMin, incomeMax }: AffordableOpportunityItem): string | null {
  if (incomeMin !== null) return `Income ${rangeWords(incomeMin, incomeMax, formatUsd)}`;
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
          <span className="note apply-by">
            {applyPhone && <Link href={phoneHref(applyPhone)}>{applyPhone}</Link>}
            {applyEmail && <Link href={`mailto:${applyEmail}`}>{applyEmail}</Link>}
          </span>
        )}
      </span>
      <span>{sizeWords(bedSizes)}</span>
      <span>
        <span className="strong num">
          {rentMin === null ? "Rent depends on income" : rangeWords(rentMin, rentMax, formatUsd)}
        </span>
        <span className="note num">{incomeWords(opportunity) ?? "Income limits are on the lottery's page"}</span>
      </span>
      <StatusTag opportunity={opportunity} />
    </li>
  );
}

function placePins(opportunities: readonly AffordableOpportunityItem[], onChoose: (id: string) => void): PlacedPin[] {
  return opportunities.flatMap((opportunity) => {
    const { latitude, longitude, rentMin, openNow, pathwayId } = opportunity;
    if (latitude === null || longitude === null) return [];
    return {
      id: pathwayId,
      latitude,
      longitude,
      pin: rentMin === null ? { kind: "home" } : { kind: "rent", rent: rentMin, opensLater: !openNow },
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
      <OptionalSelect
        label="Homes set aside for"
        hasVisibleLabel
        anyText="Any income"
        value={search.band}
        choices={Object.entries(INCOME_BANDS).map(([value, label]) => ({ value, label }))}
        onChange={(band) => onChange({ band })}
      />
      <BedsFilter value={search.beds} onChange={(beds) => onChange({ beds })} />
      <Chips
        label="Only buildings with"
        choices={YES_NO}
        values={YES_NO.map(({ value }) => value).filter((key) => search[key])}
        onChange={(keys) =>
          onChange({ open: keys.includes("open") || undefined, adapted: keys.includes("adapted") || undefined })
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

export function AffordablePage({ search, onChange, onClear }: AffordablePageProps) {
  const { data, isLoading, hasFailed, retry } = useJson<AffordableResponse>(
    `/api/affordable?${affordableQuery(search)}&limit=${MOST_BUILDINGS}`,
  );
  const [chosenId, setChosenId] = useState<string>();
  const pins = useMemo(
    () =>
      placePins(data?.opportunities ?? [], (id) => {
        setChosenId(id);
        document.getElementById(id)?.scrollIntoView({ block: "center" });
      }),
    [data],
  );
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
      <AffordableFilters search={search} onChange={onChange} />
      <div className="page-split">
        <ResultState
          isLoading={isLoading}
          hasFailed={hasFailed}
          onRetry={retry}
          onClear={onClear}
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
            fitTo={pins}
          />
          <div className="map-foot">
            <PinKey entries={PIN_MEANINGS} />
            {unplaced > 0 && (
              <p className="note">
                {unplaced} {unplaced === 1 ? "building has" : "buildings have"} no point on the map. The list has them.
              </p>
            )}
          </div>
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
