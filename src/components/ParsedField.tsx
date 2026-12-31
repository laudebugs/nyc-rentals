import { useState } from "react";
import { SuggestField } from "./SuggestField";
import { TextField, type TextFieldProps } from "./TextField";

interface ParsedFieldProps<Value> extends Omit<TextFieldProps, "value" | "onChange" | "error" | "onBlur"> {
  value: Value | null;
  onChange: (value: Value | null) => void;
  /** Gives null for text it cannot read. */
  read: (text: string) => Value | null;
  format: (value: Value) => string;
  /** Says how to write the value, such as "Write a time, like 6:30 pm." */
  errorText: string;
  /** Offers values for the words so far, to pick in place of typing. */
  suggest?: (text: string) => readonly Value[];
}

/**
 * A text field for a value with a meaning, such as a rent or a time. It keeps the person's own words while they type,
 * and tidies them when they leave. Words it cannot read count as null, so to clear those give the field a new `key`.
 */
export function ParsedField<Value>({
  value,
  onChange,
  read,
  format,
  errorText,
  suggest,
  ...rest
}: ParsedFieldProps<Value>) {
  // The words as typed, or null when the field shows the value itself.
  const [draft, setDraft] = useState<string | null>(null);
  const [hasLeft, setHasLeft] = useState(false);
  const [lastValue, setLastValue] = useState(value);
  const [sentValue, setSentValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    // The app set another value, for example from a saved search, so the words typed before no longer count.
    if (value !== sentValue) setDraft(null);
  }
  const text = draft ?? (value === null ? "" : format(value));
  const isUnreadable = draft !== null && draft.trim() !== "" && read(draft) === null;
  const fieldProps: TextFieldProps = {
    ...rest,
    value: text,
    error: isUnreadable && hasLeft ? errorText : null,
    onChange: (typed) => {
      const typedValue = read(typed);
      setDraft(typed);
      setSentValue(() => typedValue);
      onChange(typedValue);
    },
    onBlur: () => {
      setHasLeft(isUnreadable);
      if (!isUnreadable) setDraft(null);
    },
  };
  if (!suggest) return <TextField {...fieldProps} />;
  // A value the field already shows is no search, so the usual ones are offered again.
  return <SuggestField {...fieldProps} suggestions={suggest(draft ?? "").map(format)} />;
}
