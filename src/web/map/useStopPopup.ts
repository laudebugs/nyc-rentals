import type { MapGeoJSONFeature, MapLayerMouseEvent, Map as MapLibreMap } from "maplibre-gl";
import { useEffect } from "react";
import { loadMapLibre } from "./maplibre";

const STOP_LAYERS = ["transit-subway-stations", "transit-ferry-terminals", "transit-citibike-stations"];

/** A tile holds a list as its JSON text. */
function readLines(lines: unknown): string[] {
  if (Array.isArray(lines)) return lines.map(String);
  try {
    const parsed: unknown = JSON.parse(String(lines));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function describeStop({ name, mode, capacity, lines }: MapGeoJSONFeature["properties"]): string {
  if (mode === "citibike") return Number(capacity) > 0 ? `${name}. ${capacity} docks` : `${name}. Docks not stated`;
  const stopping = readLines(lines);
  return stopping.length > 0 ? `${name}. ${stopping.join(" ")}` : String(name);
}

/** Names the stop under the pointer or the finger. */
export function useStopPopup(map: MapLibreMap | null) {
  useEffect(() => {
    if (!map) return undefined;
    let hasLeft = false;
    let stopListening = () => {};
    void loadMapLibre().then(({ Popup }) => {
      if (hasLeft) return;
      const popup = new Popup({ closeButton: false, closeOnClick: false, className: "stop-popup", offset: 8 });
      const show = ({ features }: MapLayerMouseEvent) => {
        const [stop] = features ?? [];
        if (stop?.geometry.type !== "Point") return;
        const [longitude = 0, latitude = 0] = stop.geometry.coordinates;
        popup.setLngLat([longitude, latitude]).setText(describeStop(stop.properties)).addTo(map);
      };
      const hide = () => popup.remove();
      // A tap anywhere closes the name. This runs before the listeners of the layers, so a tap on a stop shows it again.
      const closing = map.on("click", hide);
      const naming = STOP_LAYERS.flatMap((layer) => [
        map.on("mousemove", layer, show),
        map.on("click", layer, show),
        map.on("mouseleave", layer, hide),
      ]);
      stopListening = () => {
        for (const listener of [closing, ...naming]) listener.unsubscribe();
        hide();
      };
    });
    return () => {
      hasLeft = true;
      stopListening();
    };
  }, [map]);
}
