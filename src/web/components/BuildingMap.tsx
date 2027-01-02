import { type ReactNode, useMemo } from "react";
import { Chips } from "../../components/Chips";
import type { IconName } from "../../components/Icon";
import { formatAddress } from "../../lib/address";
import type { BuildingClusterItem, BuildingSearchItem, BuildingSearchResponse } from "../../shared/types";
import { rentsToShow } from "../explorer/rents";
import { BUS_CLASSES, type BusClass, type MapView } from "../explorer/search";
import type { HereState } from "../lib/useHere";
import type { TransitOverlayMode } from "../map/transit";
import { PinKey, type PinMeaning } from "./PinKey";
import { type MapFrame, type MapTarget, PinMap, type PlacedPin } from "./PinMap";

const OVERLAY_CHOICES: readonly { value: TransitOverlayMode; label: string; icon: IconName }[] = [
  { value: "subway", label: "Subway", icon: "train" },
  { value: "bus", label: "Bus", icon: "bus" },
  { value: "rail", label: "Commuter rail", icon: "rails" },
  { value: "ferry", label: "Ferry", icon: "ferry" },
  { value: "citibike", label: "Citi Bike", icon: "bike" },
];
const BUILDING_PINS: readonly PinMeaning[] = [
  { pin: { kind: "rent", rent: 3500 }, meaning: "Open now" },
  { pin: { kind: "rent", rent: 3500, notOpenYet: true }, meaning: "Opens later" },
  { pin: { kind: "building" }, meaning: "Nothing listed" },
];
const GROUP_PINS: readonly PinMeaning[] = [
  { pin: { kind: "many", count: 12 }, meaning: "Buildings with homes to rent" },
  { pin: { kind: "many", count: 896, isQuiet: true }, meaning: "Buildings, nothing listed" },
];
/** The signs of the stops, said only while they are on the map. */
const STOP_PINS: Partial<Record<TransitOverlayMode, PinMeaning>> = {
  subway: { pin: { kind: "stop", mode: "subway" }, meaning: "Subway stop" },
  ferry: { pin: { kind: "stop", mode: "ferry" }, meaning: "Ferry landing" },
  citibike: { pin: { kind: "stop", mode: "bike" }, meaning: "Bike dock" },
};
const BUS_LABELS: Record<BusClass, string> = { local: "Local", sbs: "Select Bus", express: "Express" };

/** The layers that show only from close by, with the words for when the map is too far away. */
const CLOSE_LAYERS: Partial<Record<TransitOverlayMode, { fromZoom: number; name: string }>> = {
  bus: { fromZoom: 12, name: "buses" },
  citibike: { fromZoom: 14, name: "bike docks" },
};

interface BuildingMapProps {
  /** The answer of `/api/buildings` for the part of the city on the map. */
  found: BuildingSearchResponse | null;
  /** Gets a pin even when the map holds too many buildings to send them all. */
  chosen: BuildingSearchItem | undefined;
  onChoose: (bbl: string) => void;
  startView: MapView;
  zoom: number;
  target: MapTarget | undefined;
  onRest: (frame: MapFrame) => void;
  hereState: HereState;
  onOpenCluster: (cluster: BuildingClusterItem) => void;
  overlays: readonly TransitOverlayMode[];
  onOverlaysChange: (overlays: TransitOverlayMode[]) => void;
  busClasses: readonly BusClass[];
  /** Lies between the map and its key, such as the chosen building on a phone. */
  children?: ReactNode;
  onBusClassesChange: (busClasses: BusClass[]) => void;
}

/** Every home listed in the building opens after today. */
const notOpenYet = (building: BuildingSearchItem) =>
  building.activeListingCount > 0 && building.forwardDatedCount >= building.activeListingCount;

function buildingPin(building: BuildingSearchItem, isChosen: boolean): PlacedPin["pin"] {
  const { rentMin } = rentsToShow(building);
  if (building.activeListingCount > 0 && rentMin !== null) {
    return { kind: "rent", rent: rentMin, isChosen, notOpenYet: notOpenYet(building) };
  }
  return building.activeListingCount > 0 ? { kind: "home" } : { kind: "building", isChosen };
}

function placePins(
  found: BuildingSearchResponse | null,
  chosen: BuildingSearchItem | undefined,
  onChoose: BuildingMapProps["onChoose"],
  onOpenCluster: BuildingMapProps["onOpenCluster"],
): PlacedPin[] {
  if (found?.mode === "clusters") {
    return found.clusters.map((cluster) => ({
      id: cluster.clusterId,
      latitude: cluster.latitude,
      longitude: cluster.longitude,
      pin: {
        kind: "many",
        count: cluster.withListingsCount || cluster.count,
        isQuiet: cluster.withListingsCount === 0,
      },
      label: `${cluster.count.toLocaleString("en-US")} buildings, ${cluster.withListingsCount} with homes to rent. Zoom in`,
      onPress: () => onOpenCluster(cluster),
    }));
  }
  const buildings = found?.buildings ?? [];
  const isChosenFound = !chosen || buildings.some(({ bbl }) => bbl === chosen.bbl);
  return (isChosenFound ? buildings : [chosen, ...buildings]).flatMap((building) => {
    const { bbl, latitude, longitude } = building;
    if (latitude === null || longitude === null) return [];
    return {
      id: bbl,
      latitude,
      longitude,
      pin: buildingPin(building, bbl === chosen?.bbl),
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
  const { startView, target, onRest, overlays, onOverlaysChange, busClasses, onBusClassesChange } = props;
  const { found, chosen, onChoose, onOpenCluster, hereState } = props;
  const pins = useMemo(
    () => placePins(found, chosen, onChoose, onOpenCluster),
    [found, chosen, onChoose, onOpenCluster],
  );
  const hint = hintFor(props);
  const isGrouped = found?.mode === "clusters";
  const stopPins = isGrouped ? [] : overlays.flatMap((mode) => STOP_PINS[mode] ?? []);
  return (
    <div className="building-map">
      <PinMap
        label="Map of buildings. The list holds the same ones"
        pins={pins}
        startView={startView}
        target={target}
        overlays={overlays}
        busClasses={busClasses}
        onRest={onRest}
        hereState={hereState}
      >
        {hint && <p className="map-hint">{hint}</p>}
      </PinMap>
      {props.children}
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
        <PinKey entries={[...(isGrouped ? GROUP_PINS : BUILDING_PINS), ...stopPins]} />
      </div>
    </div>
  );
}
