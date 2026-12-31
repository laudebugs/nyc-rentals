import { useCallback, useMemo, useState } from "react";
import { Button } from "../../components/Button";
import { ButtonGroup } from "../../components/ButtonGroup";
import { FactStrip } from "../../components/FactStrip";
import { Tabs } from "../../components/Tabs";
import type { BuildingClusterItem, BuildingSearchResponse } from "../../shared/types";
import { AppPage } from "../components/AppPage";
import { AreaListings } from "../components/AreaListings";
import { BuildingList } from "../components/BuildingList";
import { BuildingMap } from "../components/BuildingMap";
import { FilterBar } from "../components/FilterBar";
import type { MapFrame } from "../components/PinMap";
import { PAGE_SIZE } from "../components/ResultState";
import {
  buildingsQuery,
  type ExplorerSearch,
  type MapView,
  readBusClasses,
  readMapView,
  readOverlays,
  writeList,
  writeMapView,
  writeOverlays,
} from "../explorer/search";
import { useJson } from "../lib/useJson";
import { useSettled } from "../lib/useSettled";
import type { MapPoint } from "../map/usePinPositions";

const MOST_PINS = 200;
const WHOLE_CITY: MapView = { latitude: 40.72, longitude: -73.95, zoom: 11 };
const MAP_PAUSE_MS = 250;
/** Opposite corners of each borough, for moving the map there. */
const BOROUGH_CORNERS: Record<string, readonly MapPoint[]> = {
  Manhattan: corners(40.7, -74.02, 40.88, -73.91),
  Bronx: corners(40.79, -73.93, 40.91, -73.77),
  Brooklyn: corners(40.57, -74.04, 40.74, -73.86),
  Queens: corners(40.56, -73.96, 40.8, -73.7),
  "Staten Island": corners(40.5, -74.25, 40.65, -74.05),
};

function corners(south: number, west: number, north: number, east: number): readonly MapPoint[] {
  return [
    { latitude: south, longitude: west },
    { latitude: north, longitude: east },
  ];
}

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

/** Where a new borough or address moves the map. It keeps the same array until there is a new place to go. */
function useFitTo(search: ExplorerSearch, found: BuildingSearchResponse | null): readonly MapPoint[] | undefined {
  const [startBorough] = useState(search.at ? search.borough : undefined);
  return useMemo(() => {
    if (search.q) {
      if (found?.mode !== "buildings") return undefined;
      return found.buildings.flatMap(({ latitude, longitude }) =>
        latitude === null || longitude === null ? [] : { latitude, longitude },
      );
    }
    // A link that names its own view of the map keeps it.
    return search.borough && search.borough !== startBorough ? BOROUGH_CORNERS[search.borough] : undefined;
  }, [search.q, search.borough, startBorough, found]);
}

interface ExplorerPageProps {
  search: ExplorerSearch;
  onChange: (change: ExplorerSearch) => void;
  onClear: () => void;
}

export function ExplorerPage({ search, onChange, onClear }: ExplorerPageProps) {
  const [startView] = useState(() => readMapView(search.at) ?? WHOLE_CITY);
  const [frame, setFrame] = useState<MapFrame | null>(null);
  const [opened, setOpened] = useState<readonly MapPoint[]>();
  const { list, pins } = useBuildings(search, useSettled(frame, MAP_PAUSE_MS));
  const listed = list.data?.mode === "buildings" ? list.data.buildings : null;
  const pinned = pins.data?.mode === "buildings" ? pins.data.buildings : [];
  const chosen = [...(listed ?? []), ...pinned].find(({ bbl }) => bbl === search.building);
  const place = useFitTo(search, list.data);
  const summary = list.data?.summary;
  const count = (value: number | undefined) => value?.toLocaleString("en-US") ?? "…";

  const rest = useCallback(
    (next: MapFrame) => {
      setFrame(next);
      onChange({ at: writeMapView(next.view) });
    },
    [onChange],
  );
  const choose = useCallback((building: string | undefined) => onChange({ building }), [onChange]);
  const openCluster = useCallback(({ latitude, longitude }: BuildingClusterItem) => {
    // Half of the cluster's own square on each side.
    const reach = 0.012;
    setOpened(corners(latitude - reach, longitude - reach, latitude + reach, longitude + reach));
  }, []);

  return (
    <AppPage currentHref="/" className="explorer">
      <h1 className="sr">Search buildings</h1>
      <FilterBar
        search={search}
        onChange={onChange}
        onClear={onClear}
        voucherFiscalYear={summary?.voucherFiscalYear ?? null}
      />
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
          <Button icon="pin" aria-pressed={search.view !== "list"} onClick={() => onChange({ view: undefined })}>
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
          chosenBbl={search.building}
          onChoose={choose}
          startView={startView}
          zoom={frame?.view.zoom ?? startView.zoom}
          fitTo={useLatest(place, opened)}
          onRest={rest}
          onOpenCluster={openCluster}
          overlays={useMemo(() => readOverlays({ layers: search.layers }), [search.layers])}
          onOverlaysChange={(modes) => onChange({ layers: writeOverlays(modes) })}
          busClasses={useMemo(() => readBusClasses({ buses: search.buses }), [search.buses])}
          onBusClassesChange={(classes) => onChange({ buses: writeList(classes) })}
        />
        <div className="results">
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
                    chosen={chosen}
                    onChoose={choose}
                    isLoading={list.isLoading}
                    hasFailed={list.hasFailed}
                    onRetry={list.retry}
                    onClear={onClear}
                  />
                ),
              },
              {
                id: "listings",
                label: "Homes without a building",
                content: <AreaListings search={search} onClear={onClear} />,
              },
            ]}
          />
        </div>
      </div>
    </AppPage>
  );
}

/** Whichever of the two values changed last. */
function useLatest<Value>(first: Value, second: Value): Value {
  const [held, setHeld] = useState({ first, second, latest: first });
  if (held.first !== first || held.second !== second) {
    const latest = held.second === second ? first : second;
    setHeld({ first, second, latest });
    return latest;
  }
  return held.latest;
}
