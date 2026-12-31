import type { Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useRef } from "react";

export interface MapPoint {
  latitude: number;
  longitude: number;
}

/**
 * Keeps page elements on their points while the map moves. It writes each element's position itself, so a drag draws
 * nothing in React. Give each pin `ref={keepAt(point)}`, and leave the CSS `translate` of a pin alone.
 */
export function usePinPositions(map: MapLibreMap | null) {
  const pointsByElement = useRef(new Map<HTMLElement, MapPoint>());

  useEffect(() => {
    if (!map) return undefined;
    const moveAll = () => {
      for (const [element, point] of pointsByElement.current) moveTo(map, element, point);
    };
    map.on("move", moveAll);
    map.on("resize", moveAll);
    return () => {
      map.off("move", moveAll);
      map.off("resize", moveAll);
    };
  }, [map]);

  return useCallback(
    (point: MapPoint) => (element: HTMLElement | null) => {
      if (!element || !map) return undefined;
      pointsByElement.current.set(element, point);
      moveTo(map, element, point);
      return () => {
        pointsByElement.current.delete(element);
      };
    },
    [map],
  );
}

function moveTo(map: MapLibreMap, element: HTMLElement, { latitude, longitude }: MapPoint) {
  const { x, y } = map.project([longitude, latitude]);
  element.style.translate = `${x}px ${y}px`;
}
