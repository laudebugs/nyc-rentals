import { Select } from "../../components/Select";
import { formatMonth } from "../../lib/days";
import { todayInNewYork } from "../../lib/today";
import type { SavedBuilding } from "../../shared/saved-buildings";
import { moveInMonths } from "../building/inquiry";
import { changeSaved } from "../state/useShortlist";

const NO_MONTH = "";

interface MoveInSelectProps {
  saved: SavedBuilding;
  hasVisibleLabel?: boolean;
  onMove?: () => void;
}

/** The month to move into a saved building. A month that has passed stays in the list until another is picked. */
export function MoveInSelect({ saved, hasVisibleLabel, onMove }: MoveInSelectProps) {
  const months = moveInMonths(todayInNewYork());
  const all = saved.moveIn && !months.includes(saved.moveIn) ? [saved.moveIn, ...months] : months;
  return (
    <Select
      label="Move in"
      hasVisibleLabel={hasVisibleLabel}
      choices={[
        { value: NO_MONTH, label: "No month yet" },
        ...all.map((month) => ({ value: month, label: formatMonth(month) })),
      ]}
      value={saved.moveIn ?? NO_MONTH}
      onChange={(month) => {
        changeSaved(saved.bbl, { moveIn: month || null });
        onMove?.();
      }}
    />
  );
}
