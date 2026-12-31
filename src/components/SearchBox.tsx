import type { ComponentPropsWithoutRef } from "react";
import { useRef } from "react";
import { Icon, type IconName } from "./Icon";

interface SearchBoxProps extends Omit<ComponentPropsWithoutRef<"input">, "onChange" | "value" | "type"> {
  value: string;
  onChange: (words: string) => void;
  frameClass?: string;
  icon?: IconName;
}

/** A frame with a search field and a button that clears it. Give it an `aria-label` or a `<label>`. */
export function SearchBox({ value, onChange, frameClass = "", icon = "search", ...rest }: SearchBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <span className={`input ${frameClass}`}>
      <Icon name={icon} />
      <input
        ref={inputRef}
        type="text"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...rest}
      />
      {value !== "" && (
        <button
          type="button"
          className="clear"
          aria-label="Clear the search"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
        >
          <Icon name="close" />
        </button>
      )}
    </span>
  );
}
