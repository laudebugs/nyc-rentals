import { useCallback, useRef, useState } from "react";
import type { MapPoint } from "../map/usePinPositions";

/** Where the person is, or an address they gave instead. */
interface Here extends MapPoint {
  label: string;
}

/** The five boroughs, with a little around them. */
const CITY = { south: 40.48, west: -74.27, north: 40.93, east: -73.68 };
const LONGEST_WAIT_MS = 12_000;

const REFUSED = "Your browser does not share your location with this site. Type an address instead.";
const NOT_FOUND = "Your device could not tell where it is. Try again, or type an address.";
const OUTSIDE = "You are outside New York City. Type an address in the city instead.";

const isInCity = ({ latitude, longitude }: MapPoint) =>
  latitude >= CITY.south && latitude <= CITY.north && longitude >= CITY.west && longitude <= CITY.east;

export interface HereState {
  here: Here | null;
  isLocating: boolean;
  /** Why the location did not come, for the person to read. */
  problem: string | null;
  locate: () => void;
  setHere: (here: Here | null) => void;
}

/** Holds one place to measure from. It stays in the page: neither the address bar nor storage keeps it. */
export function useHere(): HereState {
  const [here, storeHere] = useState<Here | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /** Rises with every new choice, so that a slow answer about an older one is dropped. */
  const latestChoice = useRef(0);

  const setHere = useCallback((place: Here | null) => {
    latestChoice.current += 1;
    setIsLocating(false);
    setProblem(null);
    storeHere(place);
  }, []);
  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setProblem(NOT_FOUND);
      return;
    }
    setProblem(null);
    setIsLocating(true);
    latestChoice.current += 1;
    const thisChoice = latestChoice.current;
    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => {
        if (latestChoice.current !== thisChoice) return;
        setIsLocating(false);
        if (isInCity({ latitude, longitude })) storeHere({ latitude, longitude, label: "Your location" });
        else setProblem(OUTSIDE);
      },
      ({ code, PERMISSION_DENIED }) => {
        if (latestChoice.current !== thisChoice) return;
        setIsLocating(false);
        setProblem(code === PERMISSION_DENIED ? REFUSED : NOT_FOUND);
      },
      { enableHighAccuracy: true, timeout: LONGEST_WAIT_MS, maximumAge: 60_000 },
    );
  }, []);
  return { here, isLocating, problem, locate, setHere };
}
