import { useId } from "react";
import { OptionList } from "./OptionList";
import { SearchBox } from "./SearchBox";
import { type Choice, useListbox } from "./useListbox";

interface SearchFieldProps<Value> {
  label: string;
  placeholder?: string;
  words: string;
  onWordsChange: (words: string) => void;
  /** The places that match the words so far. */
  suggestions: readonly Choice<Value>[];
  onPick: (value: Value) => void;
  /** Fewer letters than this open no list, because nearly everything would match. */
  fewestLetters?: number;
  /** Said when nothing matches. It should offer another way to search. */
  nothingFoundText: string;
}

/** Finds an address or a manager by typing part of it. */
export function SearchField<Value>({
  label,
  placeholder,
  words,
  onWordsChange,
  suggestions,
  onPick,
  fewestLetters = 2,
  nothingFoundText,
}: SearchFieldProps<Value>) {
  const id = useId();
  const hasEnoughLetters = words.trim().length >= fewestLetters;
  // The keys must not reach a suggestion that is not drawn.
  const listbox = useListbox({ choices: hasEnoughLetters ? suggestions : [], isChosen: () => false, onPick });
  const isSearching = listbox.isOpen && hasEnoughLetters;
  const hasSuggestions = isSearching && suggestions.length > 0;
  let announcement = "";
  if (isSearching) announcement = hasSuggestions ? `${suggestions.length} found` : "Nothing found";
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="pop">
        <SearchBox
          id={id}
          role="combobox"
          aria-expanded={hasSuggestions}
          aria-controls={hasSuggestions ? listbox.listId : undefined}
          aria-activedescendant={hasSuggestions ? listbox.activeId : undefined}
          aria-autocomplete="list"
          placeholder={placeholder}
          value={words}
          onChange={(typed) => {
            onWordsChange(typed);
            if (!listbox.isOpen) listbox.open();
            listbox.setWantedIndex(0);
          }}
          onKeyDown={(event) => {
            if (isSearching || event.key !== "Escape") listbox.handleListKey(event);
          }}
          onBlur={listbox.close}
        />
        <span className="sr" role="status">
          {announcement}
        </span>
        {hasSuggestions && (
          <OptionList
            id={listbox.listId}
            ref={listbox.listRef}
            label={label}
            choices={suggestions}
            activeIndex={listbox.activeIndex}
            optionId={listbox.optionId}
            isChosen={() => false}
            onPick={listbox.pick}
          />
        )}
        {isSearching && !hasSuggestions && <p className="float nothing-found">{nothingFoundText}</p>}
      </div>
    </div>
  );
}
