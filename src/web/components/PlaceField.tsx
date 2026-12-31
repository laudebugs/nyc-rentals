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
  // The words as typed, or null when the box shows the place itself.
  const [draft, setDraft] = useState<string | null>(null);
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
        <div role="alert">
          <FieldMessage kind="wrong">{problem}</FieldMessage>
        </div>
      )}
    </div>
  );
}
