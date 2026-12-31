import { type ComponentPropsWithoutRef, type ReactNode, useId, useRef } from "react";
import { ChoiceWords } from "./ChoiceWords";
import { Icon, type IconName } from "./Icon";
import { OptionList } from "./OptionList";
import { useHydrated } from "./useHydrated";
import { type Choice, useListbox } from "./useListbox";
import { useOutsidePress } from "./useOutsidePress";

export interface ListboxLook {
  /** Shown above the control. Without it the label is only read out. */
  hasVisibleLabel?: boolean;
  icon?: IconName;
  /** Goes beside a visible label, such as a button that explains it. */
  labelNote?: ReactNode;
  className?: string;
  opensUp?: boolean;
  listMinWidth?: number;
  /** Extra attributes for the button, such as its place in a toolbar. */
  buttonProps?: ComponentPropsWithoutRef<"button"> & { "data-tool"?: string };
  buttonClass?: string;
}

interface ListboxButtonProps<Value> extends ListboxLook {
  label: string;
  /** The words on the button. */
  text: string;
  /** Drawn in the place of those words. */
  look?: ReactNode;
  choices: readonly Choice<Value>[];
  chosen: readonly Value[];
  onPick: (value: Value) => void;
  isMultiple?: boolean;
  /** The name of the field in a form, which also works before scripts run. */
  name?: string;
}

/** The button and list behind Select and MultiSelect. Before scripts run it is the browser's own `<select>`. */
export function ListboxButton<Value extends string | number>({
  label,
  text,
  look,
  choices,
  chosen,
  onPick,
  isMultiple = false,
  name,
  hasVisibleLabel = false,
  icon,
  labelNote,
  className = "",
  opensUp,
  listMinWidth,
  buttonProps,
  buttonClass = "input",
}: ListboxButtonProps<Value>) {
  const id = useId();
  const isHydrated = useHydrated();
  const isChosen = (value: Value) => chosen.includes(value);
  const listbox = useListbox({ choices, isChosen, onPick, staysOpen: isMultiple });
  const boxRef = useRef<HTMLDivElement>(null);
  useOutsidePress(boxRef, listbox.isOpen, listbox.close);
  // A label of its own would hide the words on the button from screen readers, so the name holds both.
  const buttonName = hasVisibleLabel
    ? { "aria-labelledby": `${id}-label ${id}-text` }
    : { "aria-label": `${label}: ${text}` };
  const selectName = hasVisibleLabel ? { "aria-labelledby": `${id}-label` } : { "aria-label": label };

  const control = isHydrated ? (
    <div className={`pop ${hasVisibleLabel ? "" : className}`} ref={boxRef}>
      <button
        type="button"
        role="combobox"
        className={buttonClass}
        aria-haspopup="listbox"
        aria-expanded={listbox.isOpen}
        aria-controls={listbox.isOpen ? listbox.listId : undefined}
        aria-activedescendant={listbox.activeId}
        {...buttonName}
        onClick={(event) => {
          // Safari does not focus a button on click, and the keys need it.
          event.currentTarget.focus();
          if (listbox.isOpen) listbox.close();
          else listbox.open();
        }}
        onKeyDown={listbox.handleButtonKey}
        onBlur={listbox.close}
        {...buttonProps}
      >
        {icon && <Icon name={icon} />}
        <span className="grow" id={`${id}-text`}>
          <ChoiceWords label={text} look={look} />
        </span>
        <Icon name="down" className={listbox.isOpen ? "up" : ""} />
      </button>
      {name && chosen.map((value) => <input key={value} type="hidden" name={name} value={value} />)}
      {listbox.isOpen && (
        <OptionList
          id={listbox.listId}
          ref={listbox.listRef}
          label={label}
          choices={choices}
          activeIndex={listbox.activeIndex}
          optionId={listbox.optionId}
          isChosen={isChosen}
          onPick={listbox.pick}
          isMultiple={isMultiple}
          opensUp={opensUp}
          minWidth={listMinWidth}
        />
      )}
    </div>
  ) : (
    <select
      className={`input native ${hasVisibleLabel ? "" : className}`}
      name={name}
      multiple={isMultiple}
      size={1}
      {...selectName}
      defaultValue={isMultiple ? chosen.map(String) : String(chosen[0] ?? "")}
    >
      {!isMultiple && chosen.length === 0 && <option value="">{text}</option>}
      {choices.map((choice) => (
        <option key={choice.label} value={choice.value}>
          {choice.label}
        </option>
      ))}
    </select>
  );

  if (!hasVisibleLabel) return control;
  return (
    <div className={`field ${className}`}>
      <span className="label-row">
        <span className="label" id={`${id}-label`}>
          {label}
        </span>
        {labelNote}
      </span>
      {control}
    </div>
  );
}
