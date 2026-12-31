import { useEffect, useState } from "react";
import { formatUsd, readRent } from "../../lib/money";
import { FieldMessage } from "../FieldMessage";
import { Icon } from "../Icon";
import { TextField } from "../TextField";
import { usePopup } from "../usePopup";
import type { AmountRange } from "./table-model";

/** Typed text applies once typing pauses. */
const PAUSE_MS = 300;

export function rangeText([low, high]: AmountRange, noFilterText: string): string {
  if (low !== null && high !== null) return `${formatUsd(low)} to ${formatUsd(high)}`;
  if (low !== null) return `${formatUsd(low)} or more`;
  return high === null ? noFilterText : `Up to ${formatUsd(high)}`;
}

/** Null when a text is not a rent, or the lower one is higher. */
function readRange(lowText: string, highText: string): AmountRange | null {
  const low = readRent(lowText);
  const high = readRent(highText);
  const isLowWrong = lowText.trim() !== "" && low === null;
  const isHighWrong = highText.trim() !== "" && high === null;
  const isUpsideDown = low !== null && high !== null && low > high;
  return isLowWrong || isHighWrong || isUpsideDown ? null : [low, high];
}

const toText = (amount: number | null) => (amount === null ? "" : formatUsd(amount));

interface RentFilterProps {
  label: string;
  value: AmountRange;
  onChange: (range: AmountRange) => void;
  noFilterText: string;
}

/** A lowest and a highest rent, in a panel of their own. */
export function RentFilter({ label, value, onChange, noFilterText }: RentFilterProps) {
  const { isOpen, toggle, boxProps } = usePopup();
  return (
    <div className="pop" {...boxProps}>
      <button type="button" className="input" aria-haspopup="dialog" aria-expanded={isOpen} onClick={toggle}>
        <span className="sr">{label}: </span>
        <span className="grow">{rangeText(value, noFilterText)}</span>
        <Icon name="down" className={isOpen ? "up" : ""} />
      </button>
      {isOpen && <RentPanel label={label} value={value} onChange={onChange} />}
    </div>
  );
}

function RentPanel({ label, value, onChange }: Omit<RentFilterProps, "noFilterText">) {
  const [lowText, setLowText] = useState(toText(value[0]));
  const [highText, setHighText] = useState(toText(value[1]));
  const range = readRange(lowText, highText);
  const low = range?.[0] ?? null;
  const high = range?.[1] ?? null;
  const isNew = range !== null && (low !== value[0] || high !== value[1]);

  useEffect(() => {
    if (!isNew) return;
    const timer = setTimeout(() => onChange([low, high]), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [isNew, low, high, onChange]);

  return (
    <div className="float rent-panel" role="dialog" aria-label={label}>
      <div className="two-fields">
        <TextField label="From" inputMode="decimal" placeholder="Any" value={lowText} onChange={setLowText} />
        <TextField label="To" inputMode="decimal" placeholder="Any" value={highText} onChange={setHighText} />
      </div>
      <div role="status">
        {range === null && <FieldMessage kind="wrong">Write two rents, the lower one first.</FieldMessage>}
      </div>
    </div>
  );
}
