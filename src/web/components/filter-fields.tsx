import type { ReactNode } from "react";
import { AmountField } from "../../components/AmountField";
import { Chips } from "../../components/Chips";
import { ParsedField } from "../../components/ParsedField";
import { Select } from "../../components/Select";
import { useApplyAfterPause } from "../../components/useApplyAfterPause";
import type { Choice } from "../../components/useListbox";
import { formatBeds } from "../../lib/beds";
import { type NumberChoices, suggestNumbers } from "../../lib/number-suggestions";
import { LARGEST_HOUSEHOLD } from "../../shared/income-limits";
import { BOROUGHS } from "../explorer/search";

const ANY = "";
const BED_CHOICES = [0, 1, 2, 3].map((beds) => ({
  value: beds,
  label: formatBeds(beds),
  icon: beds === 0 ? ("studio" as const) : ("bed" as const),
}));

interface OptionalSelectProps {
  label: string;
  /** The first choice, which sets no filter. */
  anyText: string;
  value: string | undefined;
  choices: readonly Choice<string>[];
  onChange: (value: string | undefined) => void;
  hasVisibleLabel?: boolean;
  labelNote?: ReactNode;
  listMinWidth?: number;
}

export function OptionalSelect({ anyText, value = ANY, choices, onChange, ...rest }: OptionalSelectProps) {
  return (
    <Select
      {...rest}
      choices={[{ value: ANY, label: anyText }, ...choices]}
      value={value}
      onChange={(next) => onChange(next || undefined)}
    />
  );
}

interface BoroughFilterProps {
  value: string | undefined;
  onChange: (borough: string | undefined) => void;
  hasVisibleLabel?: boolean;
  /** Writes the county below each borough. */
  hasCounties?: boolean;
}

/** Each borough is a county too, and some of the names differ. */
const COUNTY_BY_BOROUGH: Record<(typeof BOROUGHS)[number], string> = {
  Manhattan: "New York County",
  Bronx: "Bronx County",
  Brooklyn: "Kings County",
  Queens: "Queens County",
  "Staten Island": "Richmond County",
};

export function BoroughFilter({ hasCounties = false, ...props }: BoroughFilterProps) {
  return (
    <OptionalSelect
      {...props}
      label="Borough"
      anyText="Whole city"
      choices={BOROUGHS.map((borough) => ({
        value: borough,
        label: borough,
        detail: hasCounties ? COUNTY_BY_BOROUGH[borough] : undefined,
      }))}
    />
  );
}

const HOUSEHOLD_CHOICES = Array.from({ length: LARGEST_HOUSEHOLD }, (_, index) => ({
  value: String(index + 1),
  label: index === 0 ? "1 person" : `${index + 1} people`,
}));

interface HouseholdFilterProps {
  value: number | undefined;
  onChange: (household: number | undefined) => void;
}

export function HouseholdFilter({ value, onChange }: HouseholdFilterProps) {
  return (
    <OptionalSelect
      hasVisibleLabel
      label="Household size"
      anyText="Any size"
      choices={HOUSEHOLD_CHOICES}
      value={value?.toString()}
      onChange={(household) => onChange(household === undefined ? undefined : Number(household))}
    />
  );
}

/** One size at a time: the size pressed last counts, and a second press takes it away. */
export function BedsFilter({ value, onChange }: { value?: number; onChange: (beds: number | undefined) => void }) {
  return (
    <Chips
      label="Bedrooms"
      choices={BED_CHOICES}
      values={value === undefined ? [] : [value]}
      onChange={(beds) => onChange(beds.at(-1))}
    />
  );
}

interface NumberFilterProps {
  label: string;
  value: number | null | undefined;
  /** Runs once the typing pauses. */
  onChange: (value: number | undefined) => void;
}

function readCount(text: string): number | null {
  const digits = text.trim().replaceAll(",", "");
  return /^\d{1,5}$/.test(digits) ? Number(digits) : null;
}

export function CountFilter({
  label,
  value = null,
  onChange,
  choices,
}: NumberFilterProps & { choices: NumberChoices }) {
  const { applyLater } = useApplyAfterPause(onChange);
  return (
    <ParsedField
      label={label}
      value={value}
      onChange={(count) => applyLater(count ?? undefined)}
      read={readCount}
      suggest={(text) => suggestNumbers(text, choices)}
      format={String}
      errorText="Write a whole number, like 12."
      inputMode="numeric"
    />
  );
}

export function AmountFilter({ label, value = null, onChange, per }: NumberFilterProps & { per?: "month" | "year" }) {
  const { applyLater } = useApplyAfterPause(onChange);
  return <AmountField label={label} per={per} value={value} onChange={(amount) => applyLater(amount ?? undefined)} />;
}
