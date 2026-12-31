import type { ComponentPropsWithoutRef } from "react";

interface SwitchProps extends Omit<ComponentPropsWithoutRef<"input">, "type" | "onChange" | "checked"> {
  label: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  /** Only reads the label out, for a row that already shows the words. */
  isLabelHidden?: boolean;
}

/** A setting that is on or off, and acts at once. */
export function Switch({ label, isOn, onChange, isLabelHidden = false, ...rest }: SwitchProps) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={isOn}
        aria-checked={isOn}
        onChange={(event) => onChange(event.target.checked)}
        {...rest}
      />
      <span className="rail" aria-hidden="true" />
      <span className={isLabelHidden ? "sr" : undefined}>{label}</span>
    </label>
  );
}
