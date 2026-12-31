import { formatTime, readTime } from "../lib/days";
import { ParsedField } from "./ParsedField";

interface TimeFieldProps {
  label: string;
  /** "18:30", or null when nothing is chosen. */
  value: string | null;
  onChange: (time: string | null) => void;
  help?: string;
}

export function TimeField(props: TimeFieldProps) {
  return (
    <ParsedField
      {...props}
      icon="clock"
      placeholder="6:30 pm"
      read={readTime}
      format={formatTime}
      errorText="Write a time, like 6:30 pm."
    />
  );
}
