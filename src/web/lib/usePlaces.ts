import type { Choice } from "../../components/useListbox";
import type { PlaceItem, PlacesResponse } from "../../shared/types";
import { formatAddress } from "./address";
import { useJson } from "./useJson";
import { useSettled } from "./useSettled";

const TYPING_PAUSE_MS = 250;
const FEWEST_LETTERS = 3;

/** Addresses in the city that match the words so far. Words without a letter, such as a ZIP code, look nothing up. */
export function usePlaces(words: string): readonly Choice<PlaceItem>[] {
  const text = useSettled(words.trim(), TYPING_PAUSE_MS);
  const isAddress = text.length >= FEWEST_LETTERS && /[a-z]/i.test(text);
  const { data } = useJson<PlacesResponse>(isAddress ? `/api/places?${new URLSearchParams({ text })}` : null);
  if (!isAddress || !data) return [];
  return data.places.map((place) => ({
    value: place,
    label: formatAddress(place.address),
    note: [place.borough, place.zipcode].filter(Boolean).join(" "),
  }));
}
