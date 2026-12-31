import { formatUsd, readRent } from "../lib/money";
import { ParsedField } from "./ParsedField";

interface AmountFieldProps {
  label: string;
  value: number | null;
  onChange: (amount: number | null) => void;
  help?: string;
  placeholder?: string;
}

/** A monthly rent. It also reads "3.5k". */
export function AmountField(props: AmountFieldProps) {
  return (
    <ParsedField
      {...props}
      inputMode="decimal"
      after={<span className="note">a month</span>}
      read={readRent}
      format={formatUsd}
      errorText="Write a monthly rent, like 3500 or 3.5k."
    />
  );
}
