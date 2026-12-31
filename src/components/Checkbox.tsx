import type { ComponentPropsWithoutRef } from "react";
import { CheckMark } from "./CheckMark";

interface CheckboxProps extends Omit<ComponentPropsWithoutRef<"input">, "type" | "onChange"> {
  label: string;
  /** `row` fills a table cell and hides the label, `option` is a line in a menu. */
  look?: "field" | "row" | "option";
  /** Some of a group is chosen, and not all of it. */
  isMixed?: boolean;
  /** `withShift` tells whether Shift was held, which chooses a range in a table. */
  onChange?: (isChecked: boolean, withShift: boolean) => void;
}

const LOOK_CLASS = { field: "tick", row: "pick", option: "opt" } as const;

export function Checkbox({ label, look = "field", isMixed = false, onChange, ...rest }: CheckboxProps) {
  return (
    <label className={LOOK_CLASS[look]}>
      <input
        type="checkbox"
        ref={(input) => {
          // HTML has no attribute for the mixed state.
          if (input) input.indeterminate = isMixed;
        }}
        onChange={(event) => {
          const { nativeEvent } = event;
          onChange?.(event.target.checked, nativeEvent instanceof MouseEvent && nativeEvent.shiftKey);
        }}
        {...rest}
      />
      <CheckMark />
      <span className={look === "row" ? "sr" : "grow"}>{label}</span>
    </label>
  );
}
