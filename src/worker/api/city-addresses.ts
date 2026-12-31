/** The city's own address lookup. It needs no key: https://geosearch.planninglabs.nyc */
const CITY_LOOKUP = "https://geosearch.planninglabs.nyc/v2/autocomplete";
const LONGEST_WAIT_MS = 2500;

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

export interface CityAddress {
  address: string;
  borough: string | null;
  zipcode: string | null;
  bbl: string | null;
  latitude: number;
  longitude: number;
}

export function readCityAddress({ geometry, properties }: CityFeature): CityAddress | null {
  const [longitude, latitude] = geometry?.coordinates ?? [];
  if (typeof longitude !== "number" || typeof latitude !== "number" || !properties) return null;
  const { housenumber, street, name, borough, postalcode, addendum } = properties;
  const address = housenumber && street ? `${housenumber} ${street}` : name;
  if (!address) return null;
  return {
    address,
    borough: borough ?? null,
    zipcode: postalcode ?? null,
    bbl: addendum?.pad?.bbl ?? null,
    latitude,
    longitude,
  };
}

/** Addresses that begin with the words. None when the lookup is slow or down, because our own data still answers. */
export async function findCityAddresses(text: string, most: number): Promise<CityAddress[]> {
  try {
    // The lookup gets the words alone: no cookie, and nothing about the person who asks.
    const response = await fetch(`${CITY_LOOKUP}?${new URLSearchParams({ text, size: String(most) })}`, {
      signal: AbortSignal.timeout(LONGEST_WAIT_MS),
    });
    if (!response.ok) throw new Error(`The city's address lookup answered ${response.status}`);
    const { features = [] } = (await response.json()) as { features?: CityFeature[] };
    return features.map(readCityAddress).filter((address) => address !== null);
  } catch (error) {
    console.error("Could not look the address up", error);
    return [];
  }
}
