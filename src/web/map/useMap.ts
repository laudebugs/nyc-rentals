import type { Map as MapLibreMap } from "maplibre-gl";
import { type RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DEFAULT_THEME, type Theme } from "../../lib/theme";
import { loadMapLibre, mapStyleUrl, TRANSIT_OVERLAY_LAYERS, type TransitOverlayMode } from "./maplibre";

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
const DEFAULT_VISIBLE_OVERLAYS: readonly TransitOverlayMode[] = ["subway", "bus", "rail", "ferry", "citibike"];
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

interface ShownTransit {
  visibleOverlays: readonly TransitOverlayMode[];
  busClasses: readonly string[] | undefined;
}

function applyShownTransit(map: MapLibreMap, { visibleOverlays, busClasses }: ShownTransit) {
  const active = new Set(visibleOverlays);
  for (const [mode, layerIds] of Object.entries(TRANSIT_OVERLAY_LAYERS) as [TransitOverlayMode, readonly string[]][]) {
    const visibility = active.has(mode) ? "visible" : "none";
    for (const layerId of layerIds) {
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, "visibility", visibility);
      }
    }
  }
  for (const layerId of TRANSIT_OVERLAY_LAYERS.bus) {
    if (map.getLayer(layerId)) {
      map.setFilter(layerId, busClasses ? ["in", ["get", "service_class"], ["literal", [...busClasses]]] : null);
    }
  }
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
  const styleUrl = mapStyleUrl(theme, usePrefersDark());
  // Tracks the style currently applied to the map instance so style swaps do not remount the map.
  const appliedStyleUrlRef = useRef(styleUrl);
  const { busClasses } = options;
  const shownTransitRef = useRef<ShownTransit>({ visibleOverlays, busClasses });
  shownTransitRef.current = { visibleOverlays, busClasses };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let cancelled = false;
    let instance: MapLibreMap | null = null;
    const initialStyleUrl = appliedStyleUrlRef.current;

    loadMapLibre()
      .then((maplibre) => {
        if (cancelled || !containerRef.current) return;
        instance = new maplibre.Map({
          container: containerRef.current,
          style: initialStyleUrl,
          center,
          zoom,
          maxPitch: 0,
          attributionControl: { compact: false },
        });
        // Pins need only the style. Waiting for "load" would hold them back until every tile has come.
        instance.once("style.load", () => {
          if (cancelled || !instance) return;
          applyShownTransit(instance, shownTransitRef.current);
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
    if (!map || appliedStyleUrlRef.current === styleUrl) return;
    appliedStyleUrlRef.current = styleUrl;
    map.setStyle(styleUrl);
    map.once("style.load", () => {
      applyShownTransit(map, shownTransitRef.current);
    });
  }, [map, styleUrl]);

  useEffect(() => {
    if (map) applyShownTransit(map, { visibleOverlays, busClasses });
  }, [map, visibleOverlays, busClasses]);

  return { map, loaded: status.loaded, loadError: status.loadError };
}
