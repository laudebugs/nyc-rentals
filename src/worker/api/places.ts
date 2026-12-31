import type { PlaceItem, PlacesResponse } from "../../shared/types";
import { jsonResponse } from "./http";

/** The city's own address lookup. It needs no key: https://geosearch.planninglabs.nyc */
const CITY_LOOKUP = "https://geosearch.planninglabs.nyc/v2/autocomplete";
const MOST_PLACES = 6;
const FEWEST_LETTERS = 3;
const LONGEST_TEXT = 100;
const LONGEST_WAIT_MS = 4000;

interface CityFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    housenumber?: string;
    street?: string;
    name?: string;
    borough?: string;
    postalcode?: string;
    addendum?: { pad?: { bbl?: string } };
  };
}

function readFeature({ geometry, properties }: CityFeature): Omit<PlaceItem, "isApartmentBuilding"> | null {
  const [longitude, latitude] = geometry?.coordinates ?? [];
  if (typeof longitude !== "number" || typeof latitude !== "number" || !properties) return null;
  const { housenumber, street, name, borough, postalcode, addendum } = properties;
  const address = housenumber && street ? `${housenumber} ${street}` : name;
  if (!address) return null;
  return {
    address: address.replace(/\bB'?WAY\b/i, "BROADWAY"),
    borough: borough ?? null,
    zipcode: postalcode ?? null,
    bbl: addendum?.pad?.bbl ?? null,
    latitude,
    longitude,
  };
}

async function askCity(text: string): Promise<CityFeature[]> {
  const address = `${CITY_LOOKUP}?${new URLSearchParams({ text, size: String(2 * MOST_PLACES) })}`;
  // The lookup gets the words alone: no cookie, no address of the person who asks.
  const response = await fetch(address, { signal: AbortSignal.timeout(LONGEST_WAIT_MS) });
  if (!response.ok) throw new Error(`The city's address lookup answered ${response.status}`);
  const { features } = (await response.json()) as { features?: CityFeature[] };
  return features ?? [];
}

/** Several entrances of one building come back as several places. The first one is enough. */
function withoutRepeats(places: Omit<PlaceItem, "isApartmentBuilding">[]) {
  const seen = new Set<string>();
  return places.filter(({ address, borough }) => {
    const key = `${address} ${borough}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Addresses that begin with the typed words, each with its point, and whether we hold its building. */
export async function handlePlaces(request: Request, db: D1Database, omitBody = false): Promise<Response> {
  const text = (new URL(request.url).searchParams.get("text") ?? "").trim().slice(0, LONGEST_TEXT);
  if (text.length < FEWEST_LETTERS) return jsonResponse({ places: [] } satisfies PlacesResponse, { omitBody });
  let features: CityFeature[];
  try {
    features = await askCity(text);
  } catch (error) {
    console.error("Could not look the address up", error);
    return jsonResponse({ error: "The address lookup did not answer" }, { status: 502, omitBody });
  }
  const found = withoutRepeats(features.map(readFeature).filter((place) => place !== null)).slice(0, MOST_PLACES);
  const held = await db
    .prepare("SELECT bbl FROM buildings WHERE bbl IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(found.map(({ bbl }) => bbl).filter(Boolean)))
    .all<{ bbl: string }>();
  const heldBbls = new Set((held.results ?? []).map(({ bbl }) => String(bbl)));
  const places = found.map((place) => ({
    ...place,
    isApartmentBuilding: place.bbl !== null && heldBbls.has(place.bbl),
  }));
  return jsonResponse({ places } satisfies PlacesResponse, { omitBody, cacheControl: "public, max-age=86400" });
}
