import { useState } from "react";
import { FieldMessage } from "../../components/FieldMessage";
import { IconButton } from "../../components/IconButton";
import { SearchField } from "../../components/SearchField";
import type { HereState } from "../lib/useHere";
import { FEWEST_LETTERS, nameOfSuggestion, useSuggestions } from "../lib/useSuggestions";

interface PlaceFieldProps {
  label: string;
  hereState: HereState;
}

/** Asks where to measure from: an address or a station, or where the person is now. */
export function PlaceField({ label, hereState }: PlaceFieldProps) {
  const { here, isLocating, locate, setHere, problem } = hereState;
  const [lastHere, setLastHere] = useState(here);
  // The words as typed, or null when the box shows the place itself.
  const [draft, setDraft] = useState<string | null>(null);
  // The map has a location button too. The box must not go on naming another place than the one in use.
  if (here !== lastHere) {
    setLastHere(here);
    setDraft(null);
  }
  // A manager, a ZIP code or a borough is not one point to measure from.
  const places = useSuggestions(draft ?? "").filter(({ value }) => "latitude" in value);
  return (
    <div className="place-field">
      <SearchField
        label={label}
        placeholder="Address or station"
        icon="pin"
        frameClass="wide-list"
        words={draft ?? here?.label ?? ""}
        onWordsChange={(typed) => {
          setDraft(typed);
          if (typed === "") setHere(null);
        }}
        suggestions={places}
        onPick={(picked) => {
          if (!("latitude" in picked)) return;
          setDraft(null);
          setHere({ latitude: picked.latitude, longitude: picked.longitude, label: nameOfSuggestion(picked) });
        }}
        fewestLetters={FEWEST_LETTERS}
        onBlur={() => setDraft(null)}
      />
      <IconButton
        label={isLocating ? "Finding you" : "Use my location"}
        icon="locate"
        aria-busy={isLocating}
        onClick={() => {
          setDraft(null);
          locate();
        }}
      />
      {problem && (
        // The map says it too, and is the one that screen readers announce.
        <FieldMessage kind="wrong">{problem}</FieldMessage>
      )}
    </div>
  );
}
