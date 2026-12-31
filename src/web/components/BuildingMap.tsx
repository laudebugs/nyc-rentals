import { useMemo } from "react";
import { Chips } from "../../components/Chips";
import type { BuildingClusterItem, BuildingSearchItem, BuildingSearchResponse } from "../../shared/types";
import { BUS_CLASSES, type BusClass, type MapView } from "../explorer/search";
import { formatAddress } from "../lib/address";
import type { TransitOverlayMode } from "../map/maplibre";
import type { MapPoint } from "../map/usePinPositions";
import { PinKey, type PinMeaning } from "./PinKey";
import { type MapFrame, PinMap, type PlacedPin } from "./PinMap";

const OVERLAY_CHOICES: readonly { value: TransitOverlayMode; label: string }[] = [
  { value: "subway", label: "Subway" },
  { value: "bus", label: "Bus" },
  { value: "rail", label: "Commuter rail" },
  { value: "ferry", label: "Ferry" },
  { value: "citibike", label: "Citi Bike" },
];
const PIN_MEANINGS: readonly PinMeaning[] = [
  { pin: { kind: "rent", rent: 3500 }, meaning: "Open now" },
  { pin: { kind: "rent", rent: 3500, notOpenYet: true }, meaning: "Opens later" },
  { pin: { kind: "building" }, meaning: "Nothing listed" },
];
const BUS_LABELS: Record<BusClass, string> = { local: "Local", sbs: "Select Bus", express: "Express" };

/** The layers that show only from close by, with the words for when the map is too far away. */
const CLOSE_LAYERS: Partial<Record<TransitOverlayMode, { fromZoom: number; name: string }>> = {
  bus: { fromZoom: 12, name: "buses" },
  citibike: { fromZoom: 14, name: "bike docks" },
};

interface BuildingMapProps {
  /** The answer of `/api/buildings` for the part of the city on the map. */
  found: BuildingSearchResponse | null;
  chosenBbl: string | undefined;
  onChoose: (bbl: string) => void;
  startView: MapView;
  zoom: number;
  fitTo: readonly MapPoint[] | undefined;
  onRest: (frame: MapFrame) => void;
  onOpenCluster: (cluster: BuildingClusterItem) => void;
  overlays: readonly TransitOverlayMode[];
  onOverlaysChange: (overlays: TransitOverlayMode[]) => void;
  busClasses: readonly BusClass[];
  onBusClassesChange: (busClasses: BusClass[]) => void;
}

/** Every home listed in the building opens after today. */
const notOpenYet = (building: BuildingSearchItem) =>
  building.activeListingCount > 0 && building.forwardDatedCount >= building.activeListingCount;

function buildingPin(building: BuildingSearchItem, isChosen: boolean): PlacedPin["pin"] {
  if (building.activeListingCount > 0 && building.observedRentMin !== null) {
    return { kind: "rent", rent: building.observedRentMin, isChosen, notOpenYet: notOpenYet(building) };
  }
  return building.activeListingCount > 0 ? { kind: "home" } : { kind: "building", isChosen };
}

function placePins(
  found: BuildingSearchResponse | null,
  chosenBbl: string | undefined,
  onChoose: BuildingMapProps["onChoose"],
  onOpenCluster: BuildingMapProps["onOpenCluster"],
): PlacedPin[] {
  if (found?.mode === "clusters") {
    return found.clusters.map((cluster) => ({
      id: cluster.clusterId,
      latitude: cluster.latitude,
      longitude: cluster.longitude,
      pin: { kind: "many", count: cluster.count, isQuiet: cluster.withListingsCount === 0 },
      label: `${cluster.count.toLocaleString("en-US")} buildings, ${cluster.withListingsCount} with homes to rent. Zoom in`,
      onPress: () => onOpenCluster(cluster),
    }));
  }
  return (found?.buildings ?? []).flatMap((building) => {
    const { bbl, latitude, longitude } = building;
    if (latitude === null || longitude === null) return [];
    return {
      id: bbl,
      latitude,
      longitude,
      pin: buildingPin(building, bbl === chosenBbl),
      label: formatAddress(building.address),
      onPress: () => onChoose(bbl),
    };
  });
}

/** Says what the map leaves out: buildings past the first 200, and lines that need a closer look. */
function hintFor({ found, zoom, overlays }: BuildingMapProps): string | null {
  const isPart = found?.mode === "buildings" && found.total > found.buildings.length;
  if (isPart) return `${found.buildings.length} of ${found.total.toLocaleString("en-US")} shown. Zoom in for the rest.`;
  const tooFar = overlays.flatMap((mode) => {
    const layer = CLOSE_LAYERS[mode];
    return layer && zoom < layer.fromZoom ? layer.name : [];
  });
  return tooFar.length > 0 ? `Zoom in to see ${tooFar.join(" and ")}.` : null;
}

export function BuildingMap(props: BuildingMapProps) {
  const { startView, fitTo, onRest, overlays, onOverlaysChange, busClasses, onBusClassesChange } = props;
  const { found, chosenBbl, onChoose, onOpenCluster } = props;
  const pins = useMemo(
    () => placePins(found, chosenBbl, onChoose, onOpenCluster),
    [found, chosenBbl, onChoose, onOpenCluster],
  );
  const hint = hintFor(props);
  return (
    <div className="building-map">
      <PinMap
        label="Map of buildings. The list holds the same ones"
        pins={pins}
        startView={startView}
        fitTo={fitTo}
        overlays={overlays}
        busClasses={busClasses}
        onRest={onRest}
      >
        {hint && <p className="map-hint">{hint}</p>}
      </PinMap>
      <div className="map-foot">
        <Chips label="Transit on the map" choices={OVERLAY_CHOICES} values={overlays} onChange={onOverlaysChange} />
        {overlays.includes("bus") && (
          <Chips
            label="Kinds of bus"
            choices={BUS_CLASSES.map((value) => ({ value, label: BUS_LABELS[value] }))}
            values={busClasses}
            onChange={onBusClassesChange}
          />
        )}
        <PinKey entries={PIN_MEANINGS} />
      </div>
    </div>
  );
}
