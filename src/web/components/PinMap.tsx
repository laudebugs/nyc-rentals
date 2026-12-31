import type { Map as MapLibreMap } from "maplibre-gl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ButtonGroup } from "../../components/ButtonGroup";
import { IconButton } from "../../components/IconButton";
import { MapPin, type Pin } from "../../components/MapPin";
import { Notice } from "../../components/Notice";
import { useTheme } from "../../components/ThemeProvider";
import type { Bbox } from "../../shared/types";
import type { MapView } from "../explorer/search";
import type { HereState } from "../lib/useHere";
import type { TransitOverlayMode } from "../map/transit";
import { useMap } from "../map/useMap";
import { type MapPoint, usePinPositions } from "../map/usePinPositions";
import { useStopPopup } from "../map/useStopPopup";

export interface PlacedPin extends MapPoint {
  id: string;
  pin: Pin;
  /** What the pin stands for, in words. */
  label: string;
  onPress?: () => void;
}

export interface MapFrame {
  view: MapView;
  bounds: Bbox;
}

/** Points to hold in view, or one view to go to. */
export type MapTarget = readonly MapPoint[] | MapView;

interface PinMapProps {
  label: string;
  pins: readonly PlacedPin[];
  startView: MapView;
  /** Moves the map there. A new value moves it again. */
  target?: MapTarget;
  overlays?: readonly TransitOverlayMode[];
  busClasses?: readonly string[];
  /** Runs once the map is ready and each time it comes to rest. */
  onRest?: (frame: MapFrame) => void;
  /** Adds a button that finds the person, and marks the place on the map. */
  hereState?: HereState;
  /** The target already shows the person's place, so the map does not go there on its own. */
  isHereInTarget?: boolean;
  /** Lies over the map, such as a line that says it holds only part of the buildings. */
  children?: ReactNode;
}

const NO_OVERLAYS: readonly TransitOverlayMode[] = [];
const CLOSEST_FIT_ZOOM = 15;
/** Close enough to see each building in a walk of a few minutes. */
const HERE_ZOOM = 14.5;

const wantsNoMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function readFrame(map: MapLibreMap): MapFrame {
  const center = map.getCenter();
  const bounds = map.getBounds();
  return {
    view: { latitude: center.lat, longitude: center.lng, zoom: map.getZoom() },
    bounds: { west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth() },
  };
}

function useFrameReports(map: MapLibreMap | null, onRest: PinMapProps["onRest"]) {
  const onRestRef = useRef(onRest);
  useEffect(() => {
    onRestRef.current = onRest;
  }, [onRest]);
  useEffect(() => {
    if (!map) return undefined;
    const report = () => {
      // A phone hides the map behind the list, and a hidden map shows no part of the city.
      if (map.getContainer().clientWidth > 0) onRestRef.current?.(readFrame(map));
    };
    report();
    map.on("moveend", report);
    return () => {
      map.off("moveend", report);
    };
  }, [map]);
}

const isView = (target: MapTarget): target is MapView => "zoom" in target;

function useTarget(map: MapLibreMap | null, target: MapTarget | undefined) {
  useEffect(() => {
    if (!map || !target) return;
    if (isView(target)) {
      const { latitude, longitude, zoom } = target;
      map.easeTo({ center: [longitude, latitude], zoom, animate: !wantsNoMotion() });
      return;
    }
    if (target.length === 0) return;
    const longitudes = target.map((point) => point.longitude);
    const latitudes = target.map((point) => point.latitude);
    map.fitBounds(
      [
        [Math.min(...longitudes), Math.min(...latitudes)],
        [Math.max(...longitudes), Math.max(...latitudes)],
      ],
      { padding: 48, maxZoom: CLOSEST_FIT_ZOOM, animate: !wantsNoMotion() },
    );
  }, [map, target]);
}

/** Moves to the person once they are found, or to the address they gave. */
function useGoToHere(map: MapLibreMap | null, here: MapPoint | null | undefined) {
  useEffect(() => {
    if (!map || !here) return;
    map.easeTo({ center: [here.longitude, here.latitude], zoom: HERE_ZOOM, animate: !wantsNoMotion() });
  }, [map, here]);
}

/**
 * A map with pins of the page's own over it. The list beside it must hold the same places: pins are left out of the
 * order of the Tab key, and a map can fail to load.
 */
export function PinMap({
  label,
  pins,
  startView,
  target,
  overlays = NO_OVERLAYS,
  busClasses,
  onRest,
  hereState,
  isHereInTarget = false,
  children,
}: PinMapProps) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  // The map goes its own way after the start, so a later value must not build it again.
  const [{ latitude, longitude, zoom }] = useState(startView);
  const [center] = useState<[number, number]>([longitude, latitude]);
  const { map, loadError } = useMap(canvasRef, { theme, center, zoom, visibleOverlays: overlays, busClasses });
  const keepAt = usePinPositions(map);
  useFrameReports(map, onRest);
  useTarget(map, target);
  useGoToHere(map, isHereInTarget ? null : hereState?.here);
  useStopPopup(map);

  return (
    <section className="map-frame" aria-label={label}>
      <div ref={canvasRef} className="map-canvas" />
      {map &&
        // Inside the map's own element, so a scroll, a pinch or a drag that starts on a pin still moves the map.
        createPortal(
          <div className="map-pins">
            {pins.map(({ id, pin, label: name, onPress, ...point }) => (
              <button
                key={id}
                ref={keepAt(point)}
                type="button"
                tabIndex={-1}
                aria-label={name}
                title={name}
                data-kind={pin.kind}
                onClick={onPress}
              >
                <MapPin pin={pin} />
              </button>
            ))}
            {hereState?.here && (
              <span ref={keepAt(hereState.here)} className="here" role="img" aria-label={hereState.here.label} />
            )}
          </div>,
          map.getCanvasContainer(),
        )}
      {map && (
        <div className="map-tools">
          <ButtonGroup label="Zoom">
            <IconButton label="Zoom in" icon="plus" onClick={() => map.zoomIn()} />
            <IconButton label="Zoom out" icon="minus" onClick={() => map.zoomOut()} />
          </ButtonGroup>
          {hereState && (
            <IconButton
              label={hereState.isLocating ? "Finding you" : "Show my location"}
              icon="locate"
              aria-busy={hereState.isLocating}
              onClick={hereState.locate}
            />
          )}
        </div>
      )}
      {hereState?.problem && (
        <p className="map-problem" role="alert">
          {hereState.problem}
        </p>
      )}
      {loadError && (
        <div className="map-failed">
          <Notice kind="warn" title="The map did not load">
            The list and the filters still work.
          </Notice>
        </div>
      )}
      {children}
    </section>
  );
}
