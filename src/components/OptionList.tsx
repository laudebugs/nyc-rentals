import type { CSSProperties, RefObject } from "react";
import { CheckMark } from "./CheckMark";
import { ChoiceWords } from "./ChoiceWords";
import { Icon } from "./Icon";
import { useKeepAboveKeyboard } from "./useKeepAboveKeyboard";
import { useKeepOnScreen } from "./useKeepOnScreen";
import type { Choice } from "./useListbox";

interface OptionListProps<Value> {
  id: string;
  ref: RefObject<HTMLDivElement | null>;
  label: string;
  choices: readonly Choice<Value>[];
  activeIndex: number;
  optionId: (index: number) => string;
  isChosen: (value: Value) => boolean;
  onPick: (choice: Choice<Value>) => void;
  isMultiple?: boolean;
  /** Opens above the control, for one at the bottom of a page. */
  opensUp?: boolean;
  minWidth?: number;
}

/** The open list of a Select, MultiSelect or SearchField. The control that opened it keeps the keyboard. */
export function OptionList<Value>({
  id,
  ref,
  label,
  choices,
  activeIndex,
  optionId,
  isChosen,
  onPick,
  isMultiple = false,
  opensUp = false,
  minWidth,
}: OptionListProps<Value>) {
  useKeepOnScreen(ref);
  useKeepAboveKeyboard(ref);
  const style: CSSProperties = { minWidth, ...(opensUp ? { top: "auto", bottom: "calc(100% + 6px)" } : {}) };
  return (
    <div
      id={id}
      ref={ref}
      className="float"
      role="listbox"
      tabIndex={-1}
      aria-label={label}
      aria-multiselectable={isMultiple || undefined}
      style={style}
      // A click on the list must not take the focus from the control that opened it.
      onMouseDown={(event) => event.preventDefault()}
    >
      {choices.map((choice, index) => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the control that opened the list handles every key.
        <div
          key={choice.id ?? `${choice.label} ${choice.note ?? ""}`}
          id={optionId(index)}
          role="option"
          tabIndex={-1}
          className={index === activeIndex ? "opt act" : "opt"}
          aria-selected={isChosen(choice.value)}
          onClick={() => onPick(choice)}
        >
          {isMultiple ? (
            <MultipleMark isChosen={isChosen(choice.value)} />
          ) : (
            <span className="mark">{isChosen(choice.value) && <Icon name="check" />}</span>
          )}
          {choice.icon && <Icon name={choice.icon} />}
          <span className="grow">
            <ChoiceWords {...choice} />
            {choice.detail && <span className="note">{choice.detail}</span>}
          </span>
          {choice.tag && (
            <span className="kind-tag">
              <Icon name={choice.tag.icon} />
              {choice.tag.word}
            </span>
          )}
          <span className="note num">{choice.note}</span>
        </div>
      ))}
    </div>
  );
}

/** The drawn box follows an input, so the option carries one that only draws. */
function MultipleMark({ isChosen }: { isChosen: boolean }) {
  return (
    <span aria-hidden="true">
      <input type="checkbox" hidden readOnly checked={isChosen} tabIndex={-1} />
      <CheckMark />
    </span>
  );
}
