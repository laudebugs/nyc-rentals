import { ListboxButton, type ListboxLook } from "./ListboxButton";
import type { Choice } from "./useListbox";

interface MultiSelectProps<Value> extends ListboxLook {
  label: string;
  choices: readonly Choice<Value>[];
  values: readonly Value[];
  onChange: (values: Value[]) => void;
  /** The words when nothing is chosen, such as "Any area". */
  emptyText: string;
  name?: string;
}

/** Any number of choices from a list. The list stays open while the person picks. */
export function MultiSelect<Value extends string | number>({
  values,
  onChange,
  emptyText,
  choices,
  ...rest
}: MultiSelectProps<Value>) {
  const toggle = (value: Value) =>
    onChange(values.includes(value) ? values.filter((chosen) => chosen !== value) : [...values, value]);
  const only = values.length === 1 ? choices.find((choice) => choice.value === values[0]) : undefined;
  const text = values.length === 0 ? emptyText : (only?.label ?? `${values.length} chosen`);
  return <ListboxButton {...rest} choices={choices} chosen={values} onPick={toggle} text={text} isMultiple />;
}
