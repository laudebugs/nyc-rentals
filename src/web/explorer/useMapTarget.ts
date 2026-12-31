import { useState } from "react";
import type { BuildingSearchResponse } from "../../shared/types";
import type { MapTarget } from "../components/PinMap";
import type { MapPoint } from "../map/usePinPositions";
import type { ExplorerSearch } from "./search";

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

function pointsOf(found: BuildingSearchResponse): readonly MapPoint[] {
  if (found.mode !== "buildings") return [];
  return found.buildings.flatMap(({ latitude, longitude }) =>
    latitude === null || longitude === null ? [] : { latitude, longitude },
  );
}

/**
 * Where a new borough or a typed address moves the map. The value stays the same until there is a new place to go.
 * `answer` is what the API found for this very search, or null while it is still looking.
 */
export function useSearchArea(
  { q, borough, at }: ExplorerSearch,
  answer: BuildingSearchResponse | null,
): readonly MapPoint[] | undefined {
  const place = q ?? borough;
  // A link that names its own view of the map keeps it, so the place it came with must not move the map.
  const [linkedPlace, setLinkedPlace] = useState(at ? place : undefined);
  if (linkedPlace !== undefined && place !== linkedPlace) setLinkedPlace(undefined);
  // Kept per address, so that another page of the results leaves the map alone.
  const [found, setFound] = useState<{ q: string; points: readonly MapPoint[] }>();
  if (q && answer && found?.q !== q) setFound({ q, points: pointsOf(answer) });

  if (place === undefined || place === linkedPlace) return undefined;
  if (q) return found?.q === q ? found.points : undefined;
  return BOROUGH_CORNERS[place];
}

/** Whichever of the two places changed last. */
export function useLatest(first: MapTarget | undefined, second: MapTarget | undefined): MapTarget | undefined {
  const [held, setHeld] = useState({ first, second, latest: first });
  if (held.first !== first || held.second !== second) {
    const latest = held.second === second ? first : second;
    setHeld({ first, second, latest });
    return latest;
  }
  return held.latest;
}
