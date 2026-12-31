import { ListboxButton, type ListboxLook } from "./ListboxButton";
import type { Choice } from "./useListbox";

interface SelectProps<Value> extends ListboxLook {
  label: string;
  choices: readonly Choice<Value>[];
  value: Value | null;
  onChange: (value: Value) => void;
  /** The words when nothing is chosen. */
  emptyText?: string;
  name?: string;
}

/** One choice from a list. It acts at once; there is no Apply button. */
export function Select<Value extends string | number>({
  value,
  onChange,
  emptyText = "Choose",
  choices,
  ...rest
}: SelectProps<Value>) {
  const chosen = choices.find((choice) => choice.value === value);
  return (
    <ListboxButton
      {...rest}
      choices={choices}
      chosen={value === null ? [] : [value]}
      onPick={onChange}
      text={chosen?.label ?? emptyText}
      look={chosen?.look}
    />
  );
}
