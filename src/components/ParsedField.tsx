import { useState } from "react";
import { TextField, type TextFieldProps } from "./TextField";

interface ParsedFieldProps<Value> extends Omit<TextFieldProps, "value" | "onChange" | "error" | "onBlur"> {
  value: Value | null;
  onChange: (value: Value | null) => void;
  /** Gives null for text it cannot read. */
  read: (text: string) => Value | null;
  format: (value: Value) => string;
  /** Says how to write the value, such as "Write a time, like 6:30 pm." */
  errorText: string;
}

/**
 * A text field for a value with a meaning, such as a rent or a time. It keeps the person's own words while they type,
 * and tidies them when they leave.
 */
export function ParsedField<Value>({ value, onChange, read, format, errorText, ...rest }: ParsedFieldProps<Value>) {
  // The words as typed, or null when the field shows the value itself.
  const [draft, setDraft] = useState<string | null>(null);
  const [hasLeft, setHasLeft] = useState(false);
  const text = draft ?? (value === null ? "" : format(value));
  const isUnreadable = draft !== null && draft.trim() !== "" && read(draft) === null;
  return (
    <TextField
      {...rest}
      value={text}
      error={isUnreadable && hasLeft ? errorText : null}
      onChange={(typed) => {
        setDraft(typed);
        onChange(read(typed));
      }}
      onBlur={() => {
        setHasLeft(isUnreadable);
        if (!isUnreadable) setDraft(null);
      }}
    />
  );
}
