import { useRef } from "react";
import { Icon } from "./Icon";
import { OptionList } from "./OptionList";
import { TextField, type TextFieldProps } from "./TextField";
import { useListbox } from "./useListbox";
import { useOutsidePress } from "./useOutsidePress";

interface SuggestFieldProps extends TextFieldProps {
  /** Texts to pick in place of typing. */
  suggestions: readonly string[];
}

/** A text field with a list of likely answers. The person can always type another one. */
export function SuggestField({ suggestions, onChange, onBlur, after, ...rest }: SuggestFieldProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const listbox = useListbox({
    choices: suggestions.map((text) => ({ value: text, label: text })),
    isChosen: (text) => text === rest.value,
    onPick: onChange,
  });
  useOutsidePress(boxRef, listbox.isOpen, listbox.close);
  const isShown = listbox.isOpen && suggestions.length > 0;
  /** Nothing is highlighted, so Enter keeps what the person typed. */
  const openWithoutHighlight = () => {
    listbox.open();
    listbox.clearHighlight();
  };
  return (
    <div className="pop" ref={boxRef}>
      <TextField
        {...rest}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isShown}
        aria-controls={isShown ? listbox.listId : undefined}
        aria-activedescendant={isShown ? listbox.activeId : undefined}
        onChange={(typed) => {
          onChange(typed);
          openWithoutHighlight();
        }}
        onClick={openWithoutHighlight}
        onKeyDown={(event) => {
          if (isShown || event.key !== "Escape") listbox.handleListKey(event);
        }}
        onBlur={(event) => {
          listbox.close();
          onBlur?.(event);
        }}
        after={
          <>
            {after}
            {/* The keyboard opens the list from the field itself. */}
            <button
              type="button"
              className="clear"
              tabIndex={-1}
              aria-label={`Suggestions for ${rest.label}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (isShown) {
                  listbox.close();
                  return;
                }
                boxRef.current?.querySelector("input")?.focus();
                openWithoutHighlight();
              }}
            >
              <Icon name="down" className={isShown ? "up" : ""} />
            </button>
          </>
        }
      />
      {isShown && (
        <OptionList
          id={listbox.listId}
          ref={listbox.listRef}
          label={rest.label}
          choices={suggestions.map((text) => ({ value: text, label: text }))}
          activeIndex={listbox.activeIndex}
          optionId={listbox.optionId}
          isChosen={(text) => text === rest.value}
          onPick={listbox.pick}
        />
      )}
    </div>
  );
}
