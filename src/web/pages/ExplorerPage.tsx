import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/Button";
import { ButtonGroup } from "../../components/ButtonGroup";
import { FactStrip } from "../../components/FactStrip";
import { Tabs } from "../../components/Tabs";
import type { BuildingClusterItem, BuildingSearchResponse, Suggestion } from "../../shared/types";
import { nameOfSearch } from "../account/alert-names";
import { searchPlaces } from "../account/alert-places";
import { AlertOffer } from "../components/AlertOffer";
import { AppPage } from "../components/AppPage";
import { AreaListings } from "../components/AreaListings";
import { BuildingDrawer } from "../components/BuildingDrawer";
import { BuildingList, rowIdOf } from "../components/BuildingList";
import { BuildingMap } from "../components/BuildingMap";
import { ChosenBuilding } from "../components/ChosenBuilding";
import { FilterBar } from "../components/FilterBar";
import { ManagerMatches } from "../components/ManagerMatches";
import type { MapFrame } from "../components/PinMap";
import {
  buildingsQuery,
  chosenFilters,
  type ExplorerSearch,
  type MapView,
  PAGE_SIZE,
  readBusClasses,
  readMapView,
  readOverlays,
  writeList,
  writeMapView,
  writeOverlays,
} from "../explorer/search";
import { useLatest, useSearchArea } from "../explorer/useMapTarget";
import { useClearableFilters } from "../lib/useClearableFilters";
import { useHere } from "../lib/useHere";
import { useJson } from "../lib/useJson";
import { useSettled } from "../lib/useSettled";
import { nameOfSuggestion } from "../lib/useSuggestions";

const MOST_PINS = 200;
const WHOLE_CITY: MapView = { latitude: 40.72, longitude: -73.95, zoom: 11 };
const MAP_PAUSE_MS = 250;
/** From here the API sends single buildings instead of groups. */
const BUILDINGS_ZOOM = 14;

/** The buildings for the list, and the pins for the map. Far out, the map asks for groups instead of buildings. */
function useBuildings(search: ExplorerSearch, frame: MapFrame | null) {
  const query = buildingsQuery(search, frame?.bounds ?? null);
  const offset = ((search.page ?? 1) - 1) * PAGE_SIZE;
  const list = useJson<BuildingSearchResponse>(`/api/buildings?${query}&limit=${PAGE_SIZE}&offset=${offset}`);
  // A typed address finds few buildings, so each one gets its own pin at any distance.
  const zoomParam = search.q ? "" : `&zoom=${frame?.view.zoom.toFixed(1)}`;
  const pins = useJson<BuildingSearchResponse>(frame && `/api/buildings?${query}&limit=${MOST_PINS}${zoomParam}`);
  return { list, pins };
}

/** The building that the address bar names. It is looked up when neither the list nor the map holds it. */
function useChosenBuilding(bbl: string | undefined, { list, pins }: ReturnType<typeof useBuildings>) {
  const buildingsIn = (found: BuildingSearchResponse | null) => (found?.mode === "buildings" ? found.buildings : []);
  const held = [...buildingsIn(list.data), ...buildingsIn(pins.data)].find((building) => building.bbl === bbl);
  const isMissing = bbl !== undefined && !held && !list.isLoading && !pins.isLoading;
  const lookup = useJson<BuildingSearchResponse>(isMissing ? `/api/buildings?q=${bbl}&limit=1` : null);
  return held ?? buildingsIn(lookup.data).find((building) => building.bbl === bbl);
}

/** Gives the keyboard back to the building's row, or to the results when no row shows it. */
function useFocusAfterClose(building: string | undefined) {
  const resultsRef = useRef<HTMLDivElement>(null);
  const lastBuilding = useRef(building);
  useEffect(() => {
    // The page holds the focus only when it was inside the details. Someone typing in a filter keeps it.
    const hasLostFocus = document.activeElement === document.body;
    if (!building && lastBuilding.current && hasLostFocus) {
      const row = document.getElementById(rowIdOf(lastBuilding.current));
      (row ?? resultsRef.current)?.focus();
    }
    lastBuilding.current = building;
  }, [building]);
  return resultsRef;
}

const emptyTextFor = (search: ExplorerSearch) =>
  search.q
    ? `We found no building for “${search.q}”. Try the street number and name, such as 343 Gold Street, or a ZIP code.`
    : "No building on this part of the map passes every filter. Move the map, or drop a filter.";

interface ExplorerPageProps {
  search: ExplorerSearch;
  onChange: (change: ExplorerSearch) => void;
  onClear: () => void;
}

export function ExplorerPage({ search, onChange, onClear }: ExplorerPageProps) {
  const [startView] = useState(() => readMapView(search.at) ?? WHOLE_CITY);
  const [frame, setFrame] = useState<MapFrame | null>(null);
  const [openedCluster, setOpenedCluster] = useState<MapView>();
  const { clearCount, change, clear } = useClearableFilters(onChange, onClear);
  const found = useBuildings(search, useSettled(frame, MAP_PAUSE_MS));
  const { list, pins } = found;
  const listed = list.data?.mode === "buildings" ? list.data.buildings : null;
  const chosen = useChosenBuilding(search.building, found);
  const searchArea = useSearchArea(search, list.isLoading || list.hasFailed ? null : list.data);
  const target = useLatest(searchArea, openedCluster);
  const overlays = useMemo(() => readOverlays({ layers: search.layers }), [search.layers]);
  const busClasses = useMemo(() => readBusClasses({ buses: search.buses }), [search.buses]);
  const resultsRef = useFocusAfterClose(search.building);
  const [linkedBuilding] = useState(search.building);
  /** On a phone, whether the details were opened from the map, which is then where to go back to. */
  const [cameFromMap, setCameFromMap] = useState(false);
  const hereState = useHere();
  const summary = list.data?.summary;
  const count = (value: number | undefined) => value?.toLocaleString("en-US") ?? "…";

  const rememberView = useCallback(
    (next: MapFrame) => {
      setFrame(next);
      onChange({ at: writeMapView(next.view) });
    },
    [onChange],
  );
  const choose = useCallback((building: string | undefined) => onChange({ building }), [onChange]);
  const { setHere } = hereState;
  const router = useRouter();
  const followSuggestion = useCallback(
    (picked: Suggestion) => {
      if (picked.kind === "manager") {
        void router.navigate({ to: "/managers/$slug", params: { slug: picked.slug } });
      } else if (picked.kind === "zip") {
        onChange({ q: picked.zipcode, building: undefined, page: undefined });
      } else if (picked.kind === "borough") {
        onChange({ q: undefined, borough: picked.borough, building: undefined, page: undefined });
      } else {
        const { latitude, longitude } = picked;
        setHere({ latitude, longitude, label: nameOfSuggestion(picked) });
        const isBuilding = "bbl" in picked;
        onChange({
          q: undefined,
          // A borough filter would move the map to that borough instead.
          borough: undefined,
          building: isBuilding ? picked.bbl : undefined,
          page: undefined,
          // A phone shows the map or the list, and only the map can show a place.
          ...(isBuilding ? {} : { view: undefined }),
        });
      }
    },
    [router, setHere, onChange],
  );
  const openCluster = useCallback(
    ({ latitude, longitude }: BuildingClusterItem) => setOpenedCluster({ latitude, longitude, zoom: BUILDINGS_ZOOM }),
    [],
  );

  return (
    <AppPage currentHref="/" className="explorer">
      <h1 className="sr">Search buildings</h1>
      <FilterBar
        search={search}
        onChange={change}
        onClear={clear}
        onPickSuggestion={followSuggestion}
        clearCount={clearCount}
        voucherFiscalYear={summary?.voucherFiscalYear ?? null}
        alertOffer={
          <AlertOffer
            kind="search"
            name={nameOfSearch(search)}
            filters={chosenFilters(search).map(({ label }) => label)}
            places={searchPlaces(search, frame?.bounds ?? null)}
          />
        }
      />
      <ManagerMatches words={search.q} />
      <FactStrip
        facts={[
          { label: search.q ? "Buildings found" : "Buildings on the map", value: count(list.data?.total) },
          { label: "Have homes to rent", value: count(summary?.withListings) },
          { label: "Have rent-stabilized homes", value: count(summary?.rentStabilized) },
          { label: "Phone or email found", value: count(summary?.withContact) },
        ]}
      />
      <p className="sr" role="status">
        {list.data && !list.isLoading ? `${count(list.data.total)} buildings` : ""}
      </p>
      <div className="view-switch">
        <ButtonGroup label="Show">
          <Button
            icon="pin"
            aria-pressed={search.view !== "list"}
            onClick={() => {
              setCameFromMap(false);
              onChange({ view: undefined });
            }}
          >
            Map
          </Button>
          <Button icon="bullets" aria-pressed={search.view === "list"} onClick={() => onChange({ view: "list" })}>
            List
          </Button>
        </ButtonGroup>
      </div>
      <div className="split" data-view={search.view ?? "map"}>
        <BuildingMap
          found={pins.data}
          chosen={chosen}
          onChoose={choose}
          startView={startView}
          zoom={frame?.view.zoom ?? startView.zoom}
          target={target}
          onRest={rememberView}
          hereState={hereState}
          onOpenCluster={openCluster}
          overlays={overlays}
          onOverlaysChange={(modes) => onChange({ layers: writeOverlays(modes) })}
          busClasses={busClasses}
          onBusClassesChange={(classes) => onChange({ buses: writeList(classes) })}
        >
          {chosen && (
            <ChosenBuilding
              building={chosen}
              onShowDetails={() => {
                setCameFromMap(true);
                onChange({ view: "list" });
              }}
              onClose={() => choose(undefined)}
            />
          )}
        </BuildingMap>
        {search.building && (
          <BuildingDrawer
            key={search.building}
            bbl={search.building}
            isListView={search.view === "list"}
            takesFocus={search.building !== linkedBuilding}
            backWords={cameFromMap ? "Back to the map" : "Back to the list"}
            onClose={() => {
              setCameFromMap(false);
              onChange(cameFromMap ? { view: undefined } : { building: undefined });
            }}
          />
        )}
        <div ref={resultsRef} tabIndex={-1} className="results" hidden={search.building !== undefined}>
          <Tabs
            label="Results"
            tabs={[
              {
                id: "buildings",
                label: "Buildings",
                content: (
                  <BuildingList
                    buildings={listed}
                    total={list.data?.total ?? 0}
                    page={search.page ?? 1}
                    onPageChange={(page) => onChange({ page: page === 1 ? undefined : page })}
                    onChoose={choose}
                    isLoading={list.isLoading}
                    hasFailed={list.hasFailed}
                    onRetry={list.retry}
                    onClear={clear}
                    emptyText={emptyTextFor(search)}
                  />
                ),
              },
              {
                id: "listings",
                label: "Homes without a building",
                content: <AreaListings search={search} onClear={clear} />,
              },
            ]}
          />
        </div>
      </div>
    </AppPage>
  );
}
