import { Icon, type IconName } from "./Icon";

interface ChipsProps<Value> {
  label: string;
  choices: readonly { value: Value; label: string; icon?: IconName }[];
  values: readonly Value[];
  onChange: (values: Value[]) => void;
}

/** A few short choices side by side, any number of them on. */
export function Chips<Value extends string | number>({ label, choices, values, onChange }: ChipsProps<Value>) {
  const toggle = (value: Value) =>
    onChange(values.includes(value) ? values.filter((chosen) => chosen !== value) : [...values, value]);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset draws its own frame and cannot be a flex box everywhere.
    <div className="chips" role="group" aria-label={label}>
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          className="chip"
          aria-pressed={values.includes(choice.value)}
          onClick={() => toggle(choice.value)}
        >
          {choice.icon && <Icon name={choice.icon} />}
          {choice.label}
        </button>
      ))}
    </div>
  );
}
