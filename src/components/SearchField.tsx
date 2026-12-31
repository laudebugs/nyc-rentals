import { useId } from "react";
import type { IconName } from "./Icon";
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
  /** Said when nothing matches. It should offer another way to search. Leave it out where any words will do. */
  nothingFoundText?: string;
  icon?: IconName;
  /** Leaves the label to screen readers, where the placeholder says the same. */
  isLabelHidden?: boolean;
  frameClass?: string;
  onBlur?: () => void;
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
  icon,
  isLabelHidden = false,
  frameClass,
  onBlur,
}: SearchFieldProps<Value>) {
  const id = useId();
  const hasEnoughLetters = words.trim().length >= fewestLetters;
  // The keys must not reach a suggestion that is not drawn.
  const listbox = useListbox({ choices: hasEnoughLetters ? suggestions : [], isChosen: () => false, onPick });
  const isSearching = listbox.isOpen && hasEnoughLetters;
  const hasSuggestions = isSearching && suggestions.length > 0;
  let announcement = "";
  if (hasSuggestions) {
    announcement = `${suggestions.length} found`;
  } else if (isSearching && nothingFoundText) {
    announcement = "Nothing found";
  }
  return (
    <div className={`field ${frameClass ?? ""}`}>
      <label htmlFor={id} className={isLabelHidden ? "sr" : undefined}>
        {label}
      </label>
      <div className="pop">
        <SearchBox
          id={id}
          icon={icon}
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
            listbox.highlightFirst();
          }}
          onKeyDown={(event) => {
            if (isSearching || event.key !== "Escape") listbox.handleListKey(event);
          }}
          onBlur={() => {
            listbox.close();
            onBlur?.();
          }}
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
        {isSearching && !hasSuggestions && nothingFoundText && (
          <p className="float nothing-found">{nothingFoundText}</p>
        )}
      </div>
    </div>
  );
}
