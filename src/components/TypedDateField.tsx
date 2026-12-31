import { type Day, formatDay, readDay } from "../lib/days";
import { ParsedField } from "./ParsedField";

interface TypedDateFieldProps {
  label: string;
  value: Day | null;
  onChange: (day: Day | null) => void;
  earliest: Day;
  help?: string;
}

/** A day that is quicker to type than to find in a calendar. */
export function TypedDateField({ earliest, ...rest }: TypedDateFieldProps) {
  const readOpenDay = (text: string) => {
    const day = readDay(text);
    return day !== null && day >= earliest ? day : null;
  };
  return (
    <ParsedField
      {...rest}
      icon="calendar"
      placeholder={formatDay(earliest)}
      read={readOpenDay}
      format={formatDay}
      errorText={`Write a day from ${formatDay(earliest)} on, like 4 January 2027.`}
    />
  );
}
