import type { MapGeoJSONFeature, MapLayerMouseEvent, Map as MapLibreMap } from "maplibre-gl";
import { useEffect } from "react";
import { familyOf } from "../../lib/subway";
import { loadMapLibre } from "./maplibre";
import { readStopSigns } from "./stop-signs";
import { STOP_LAYERS } from "./transit";

export function describeStop({ name, mode, capacity }: MapGeoJSONFeature["properties"]): string {
  if (mode !== "citibike") return String(name);
  return Number(capacity) > 0 ? `${name}. ${capacity} docks` : `${name}. Docks not stated`;
}

/** The name of a stop, then the signs of its lines. MapLibre owns the popup, so React does not draw it. */
function drawStopName(properties: MapGeoJSONFeature["properties"]): DocumentFragment {
  const box = document.createDocumentFragment();
  box.append(describeStop(properties));
  for (const line of readStopSigns(properties.lines)) {
    const sign = document.createElement("span");
    sign.className = `bullet bullet-${familyOf(line)}`;
    sign.textContent = line;
    box.append(" ", sign);
  }
  return box;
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
      const show = ({ features, originalEvent }: MapLayerMouseEvent) => {
        // A pin over the stop says its own name.
        if (originalEvent.target !== map.getCanvas()) return;
        const [stop] = features ?? [];
        if (stop?.geometry.type !== "Point") return;
        const [longitude = 0, latitude = 0] = stop.geometry.coordinates;
        popup.setLngLat([longitude, latitude]).setDOMContent(drawStopName(stop.properties)).addTo(map);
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
