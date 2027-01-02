import type { IconName } from "../../components/Icon";
import { SubwayLines } from "../../components/SubwayLines";
import type { Choice } from "../../components/useListbox";
import { formatAddress } from "../../lib/address";
import { countOf } from "../../lib/count";
import { signsOf } from "../../lib/subway";
import type { Suggestion, SuggestResponse } from "../../shared/types";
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
      return `${[found.borough, found.zipcode].filter(Boolean).join(" ")}, ${homes}`;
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

function idOf(found: Suggestion): string {
  switch (found.kind) {
    case "building":
    case "project":
      return `${found.kind} ${found.bbl}`;
    case "address":
      return `address ${found.address} ${found.borough}`;
    case "station":
      return `station ${found.stopId}`;
    default:
      return `${found.kind} ${nameOfSuggestion(found)}`;
  }
}

function toChoice(found: Suggestion): Choice<Suggestion> {
  const label = nameOfSuggestion(found);
  const isStation = found.kind === "station";
  return {
    id: idOf(found),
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

const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[\s,.-]+/)
    .filter(Boolean);

/** Whether every word typed by now begins a word of the suggestion. */
function stillFits(words: string, { label, detail }: Choice<Suggestion>): boolean {
  const held = wordsOf(`${label} ${detail ?? ""}`);
  return wordsOf(words).every((typed) => held.some((word) => word.startsWith(typed)));
}

/**
 * What the words so far may mean, each with a tag that says what it is. While the next answer is on its way, only the
 * suggestions that still fit stay, so that Enter never picks one for words that are gone.
 */
export function useSuggestions(words: string): readonly Choice<Suggestion>[] {
  const typed = words.trim();
  const text = useSettled(typed, TYPING_PAUSE_MS);
  const isLongEnough = text.length >= FEWEST_LETTERS;
  const { data, isLoading } = useJson<SuggestResponse>(
    isLongEnough ? `/api/suggest?${new URLSearchParams({ text })}` : null,
  );
  if (!isLongEnough || !data) return [];
  const choices = data.suggestions.map(toChoice);
  const isCurrent = typed === text && !isLoading;
  return isCurrent ? choices : choices.filter((choice) => stillFits(typed, choice));
}
