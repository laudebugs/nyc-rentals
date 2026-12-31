import type { IconName } from "../../components/Icon";
import { SubwayLines } from "../../components/SubwayLines";
import type { Choice } from "../../components/useListbox";
import { signsOf } from "../../lib/subway";
import type { Suggestion, SuggestResponse } from "../../shared/types";
import { formatAddress } from "./address";
import { countOf } from "./count";
import { useJson } from "./useJson";
import { useSettled } from "./useSettled";

const TYPING_PAUSE_MS = 200;
export const FEWEST_LETTERS = 2;

const TAGS: Readonly<Record<Suggestion["kind"], { icon: IconName; word: string }>> = {
  building: { icon: "building", word: "Building" },
  project: { icon: "key", word: "Affordable homes" },
  address: { icon: "pin", word: "Address" },
  station: { icon: "train", word: "Station" },
  manager: { icon: "person", word: "Manager" },
  zip: { icon: "mail", word: "ZIP code" },
  borough: { icon: "city", word: "Borough" },
};

/** The name of a suggestion, as the box and the map show it. */
export function nameOfSuggestion(found: Suggestion): string {
  switch (found.kind) {
    case "building":
    case "address":
      return formatAddress(found.address);
    case "zip":
      return found.zipcode;
    case "borough":
      return found.borough;
    default:
      return formatAddress(found.name);
  }
}

function detailOf(found: Suggestion): string | undefined {
  switch (found.kind) {
    case "building": {
      const homes = found.homesToRent > 0 ? `${found.homesToRent} to rent` : countOf(found.homes, "home", "homes");
      return `${found.borough}, ${homes}`;
    }
    case "project":
      return `${formatAddress(found.address)}, ${found.borough}`;
    case "address":
      return [found.borough, found.zipcode].filter(Boolean).join(" ");
    case "zip":
      return `${found.borough}, ${countOf(found.buildings, "building", "buildings")}`;
    default:
      return undefined;
  }
}

function toChoice(found: Suggestion): Choice<Suggestion> {
  const label = nameOfSuggestion(found);
  const isStation = found.kind === "station";
  return {
    value: found,
    label: isStation ? `${label}, lines ${signsOf(found.lines).join(", ")}` : label,
    look: isStation && (
      <>
        {label} <SubwayLines lines={signsOf(found.lines)} />
      </>
    ),
    detail: detailOf(found),
    tag: TAGS[found.kind],
  };
}

/** What the words so far may mean, each with a tag that says what it is. `kinds` keeps only some of them. */
export function useSuggestions(words: string, kinds?: readonly Suggestion["kind"][]): readonly Choice<Suggestion>[] {
  const text = useSettled(words.trim(), TYPING_PAUSE_MS);
  const isLongEnough = text.length >= FEWEST_LETTERS;
  const { data } = useJson<SuggestResponse>(isLongEnough ? `/api/suggest?${new URLSearchParams({ text })}` : null);
  if (!isLongEnough || !data) return [];
  return data.suggestions.filter(({ kind }) => !kinds || kinds.includes(kind)).map(toChoice);
}
