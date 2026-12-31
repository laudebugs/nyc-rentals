import { useId } from "react";
import { CheckMark } from "./CheckMark";

interface RadioGroupProps<Value> {
  label: string;
  choices: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}

/** One choice from a few, all in view. */
export function RadioGroup<Value extends string>({ label, choices, value, onChange }: RadioGroupProps<Value>) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label}>
      {choices.map((choice) => (
        <label key={choice.value} className="tick">
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={choice.value === value}
            onChange={() => onChange(choice.value)}
          />
          <CheckMark isRound />
          <span>{choice.label}</span>
        </label>
      ))}
    </div>
  );
}
