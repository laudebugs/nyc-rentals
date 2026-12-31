import { formatUsd, readIncome, readRent } from "../lib/money";
import { INCOMES, RENTS, suggestNumbers } from "../lib/number-suggestions";
import { ParsedField } from "./ParsedField";

interface AmountFieldProps {
  label: string;
  value: number | null;
  onChange: (amount: number | null) => void;
  help?: string;
  placeholder?: string;
  per?: "month" | "year";
}

/** Smaller numbers are the start of a longer one, as in "35" on the way to 3,500. They must not filter yet. */
const atLeast = (lowest: number, read: (text: string) => number | null) => (text: string) => {
  const amount = read(text);
  return amount !== null && amount >= lowest ? amount : null;
};

const KINDS = {
  month: {
    suggest: (text: string) => suggestNumbers(text, RENTS),
    read: atLeast(100, readRent),
    errorText: "Write a monthly rent, like 3500 or 3.5k.",
  },
  year: {
    suggest: (text: string) => suggestNumbers(text, INCOMES),
    read: atLeast(1000, readIncome),
    errorText: "Write a yearly income, like 45000 or 45k.",
  },
};

/** A monthly rent or a yearly income. It also reads "3.5k". */
export function AmountField({ per = "month", ...props }: AmountFieldProps) {
  return (
    <ParsedField
      {...props}
      inputMode="decimal"
      after={<span className="note">a {per}</span>}
      {...KINDS[per]}
      format={formatUsd}
    />
  );
}
