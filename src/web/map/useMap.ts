import type { Map as MapLibreMap } from "maplibre-gl";
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_THEME, type Theme } from "../../lib/theme";
import { loadMapLibre, mapLookFor } from "./maplibre";
import { MAP_PALETTES, type MapLook } from "./palettes";
import { drawImagesOnDemand } from "./stop-images";
import { buildMapStyle } from "./style";
import { type ShownTransit, showTransit, type TransitOverlayMode } from "./transit";

export interface UseMapOptions {
  theme?: Theme;
  center?: [number, number];
  zoom?: number;
  visibleOverlays?: readonly TransitOverlayMode[];
  /** The kinds of bus to draw while the bus overlay shows: `local`, `sbs`, `express`. Every kind when left out. */
  busClasses?: readonly string[];
}

export interface UseMapState {
  map: MapLibreMap | null;
  loaded: boolean;
  loadError: string | null;
}

export interface MapLoadReducerState {
  loaded: boolean;
  loadError: string | null;
}

const DEFAULT_NYC_CENTER: [number, number] = [-73.95, 40.73];
const DEFAULT_NYC_ZOOM = 11.5;
const DEFAULT_VISIBLE_OVERLAYS: readonly TransitOverlayMode[] = ["subway"];
const PRE_LOAD_ERROR_MESSAGE = "Map tiles could not load. Use the building list while the map recovers.";

/**
 * Pure state transition for MapLibre `load` and `error` events:
 * records an error only when it fires before initial `load`, and clears it on `load`.
 * Post-load tile errors are ignored because no second `load` event fires to clear a banner.
 */
export function reduceMapLoadEvent(state: MapLoadReducerState, event: "load" | "error"): MapLoadReducerState {
  if (event === "load") {
    return { loaded: true, loadError: null };
  }
  if (state.loaded) {
    return state;
  }
  return { loaded: false, loadError: PRE_LOAD_ERROR_MESSAGE };
}

const DARK_QUERY = "(prefers-color-scheme: dark)";

function watchDeviceTheme(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether the device asks for dark colors, now and after each change. */
const usePrefersDark = () =>
  useSyncExternalStore(
    watchDeviceTheme,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false,
  );

/**
 * Browser-only React 19 hook managing a MapLibre GL instance, theme-synced style updates,
 * transit overlay toggles, and pre-load error fallback without re-rendering on pan/zoom.
 */
export function useMap(containerRef: RefObject<HTMLDivElement | null>, options: UseMapOptions = {}): UseMapState {
  const theme = options.theme ?? DEFAULT_THEME;
  const center = options.center ?? DEFAULT_NYC_CENTER;
  const zoom = options.zoom ?? DEFAULT_NYC_ZOOM;
  const visibleOverlays = options.visibleOverlays ?? DEFAULT_VISIBLE_OVERLAYS;

  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [status, setStatus] = useState<MapLoadReducerState>({ loaded: false, loadError: null });
  const look = mapLookFor(theme, usePrefersDark());
  // Tracks the look currently applied to the map instance so a change of theme does not remount the map.
  const appliedLookRef = useRef<MapLook>(look);
  const { busClasses } = options;
  const shownTransitRef = useRef<ShownTransit>({ visibleOverlays, busClasses });
  shownTransitRef.current = { visibleOverlays, busClasses };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let cancelled = false;
    let instance: MapLibreMap | null = null;

    loadMapLibre()
      .then((maplibre) => {
        if (cancelled || !containerRef.current) return;
        instance = new maplibre.Map({
          container: containerRef.current,
          style: buildMapStyle(appliedLookRef.current, window.location.origin),
          center,
          zoom,
          maxPitch: 0,
          attributionControl: { compact: false },
        });
        drawImagesOnDemand(instance, () => ({
          palette: MAP_PALETTES[appliedLookRef.current],
          isDark: appliedLookRef.current.startsWith("dark"),
        }));
        // Pins need only the style. Waiting for "load" would hold them back until every tile has come.
        instance.once("style.load", () => {
          if (cancelled || !instance) return;
          showTransit(instance, MAP_PALETTES[appliedLookRef.current], shownTransitRef.current);
          setMap(instance);
        });
        instance.on("load", () => {
          if (!cancelled) setStatus((prev) => reduceMapLoadEvent(prev, "load"));
        });
        instance.on("error", () => {
          if (cancelled) return;
          setStatus((prev) => reduceMapLoadEvent(prev, "error"));
        });
      })
      .catch(() => {
        if (!cancelled) {
          setStatus((prev) => reduceMapLoadEvent(prev, "error"));
        }
      });

    return () => {
      cancelled = true;
      instance?.remove();
      setMap(null);
      setStatus({ loaded: false, loadError: null });
    };
  }, [containerRef, center[0], center[1], zoom]);

  useEffect(() => {
    if (!map || appliedLookRef.current === look) return undefined;
    appliedLookRef.current = look;
    // A whole new style also drops the pictures drawn in the old colors.
    map.setStyle(buildMapStyle(look, window.location.origin), { diff: false });
    const showTransitAgain = () => showTransit(map, MAP_PALETTES[look], shownTransitRef.current);
    map.once("style.load", showTransitAgain);
    // A second change of theme can come before the first style is there.
    return () => {
      map.off("style.load", showTransitAgain);
    };
  }, [map, look]);

  useEffect(() => {
    // Between two themes the map has no style yet, and the new one brings the transit with it.
    const hasStyle = map?.getLayer("background") !== undefined;
    if (map && hasStyle) {
      showTransit(map, MAP_PALETTES[appliedLookRef.current], { visibleOverlays, busClasses });
    }
  }, [map, visibleOverlays, busClasses]);

  return { map, loaded: status.loaded, loadError: status.loadError };
}
