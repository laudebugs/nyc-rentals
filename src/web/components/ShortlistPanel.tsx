import { useState } from "react";
import { Button } from "../../components/Button";
import { Checkbox } from "../../components/Checkbox";
import { IconButton } from "../../components/IconButton";
import { Link } from "../../components/Link";
import { NoteField } from "../../components/NoteField";
import { Select } from "../../components/Select";
import { countOf } from "../../lib/count";
import { type Day, firstOfMonth, formatMonth } from "../../lib/days";
import { todayInNewYork } from "../../lib/today";
import { OUTREACH_STEPS, type SavedBuilding } from "../../shared/saved-buildings";
import { isPublicHousing } from "../building/facts";
import { describeOpenings, describeTiming } from "../building/planning";
import { focusInRow, focusNeighbour, rowId } from "../saved/focus";
import { canCompareMore, groupByMonth, MOST_COMPARED, type MonthGroup, type Shortlist } from "../state/shortlist";
import { type DetailsByBbl, isLoaded, type SavedDetail } from "../state/useBuildingDetails";
import { changeSaved, removeSaved } from "../state/useShortlist";
import { MoveInSelect } from "./MoveInSelect";

const MOST_NOTE_CHARACTERS = 500;
const STEP_CHOICES = OUTREACH_STEPS.map((step) => ({ value: step, label: step }));

interface NoteOfProps {
  saved: SavedBuilding;
  isWriting: boolean;
  onWritingChange: (isWriting: boolean) => void;
}

function NoteOf({ saved, isWriting, onWritingChange }: NoteOfProps) {
  if (isWriting) {
    return (
      <div className="saved-note">
        <NoteField
          label={`Your note about ${saved.address}`}
          value={saved.note}
          onChange={(note) => changeSaved(saved.bbl, { note })}
          mostCharacters={MOST_NOTE_CHARACTERS}
        />
        <Button onClick={() => onWritingChange(false)}>Done</Button>
      </div>
    );
  }
  return (
    <div className="saved-note">
      {saved.note && <p>{saved.note}</p>}
      <Button
        kind="text"
        icon="edit"
        aria-label={`${saved.note ? "Change" : "Add"} the note about ${saved.address}`}
        onClick={() => onWritingChange(true)}
      >
        {saved.note ? "Change the note" : "Add a note"}
      </Button>
    </div>
  );
}

interface SavedRowProps {
  saved: SavedBuilding;
  /** Undefined while it loads. */
  detail: SavedDetail | undefined;
  isWriting: boolean;
  onWritingChange: (isWriting: boolean) => void;
  /** Counts the refusals to compare one more, so that each is read out. Zero shows nothing. */
  refusals: number;
  onCompare: (saved: SavedBuilding, isCompared: boolean) => void;
}

function openingWords({ saved, detail }: Pick<SavedRowProps, "saved" | "detail">): string {
  if (detail === undefined) return "Looking for homes";
  if (detail === "missing") return "No longer in our records";
  if (detail === "failed") return "Its homes did not load";
  return describeOpenings(detail.listings, saved.moveIn, todayInNewYork());
}

function remove({ bbl }: SavedBuilding) {
  const index = [...document.querySelectorAll(".saved-row")].findIndex(({ id }) => id === rowId(bbl));
  removeSaved(bbl);
  focusNeighbour(".saved-row .name", index);
}

function SavedRow({ saved, detail, isWriting, onWritingChange, refusals, onCompare }: SavedRowProps) {
  const refusalId = `${rowId(saved.bbl)}-refusal`;
  return (
    <li className="saved-row" id={rowId(saved.bbl)}>
      <div className="saved-what">
        <Link href={`/?building=${saved.bbl}`} className="name">
          {saved.address}
        </Link>
        <span className="note">
          {saved.borough}. {openingWords({ saved, detail })}
        </span>
        <NoteOf saved={saved} isWriting={isWriting} onWritingChange={onWritingChange} />
      </div>
      <fieldset className="saved-plan">
        <legend className="sr">Your plan for {saved.address}</legend>
        <MoveInSelect
          saved={saved}
          hasVisibleLabel
          // Another month puts the row in another part of the page, as a new one.
          onMove={() => focusInRow(saved.bbl, "[role=combobox]")}
        />
        <Select
          label="How far along"
          hasVisibleLabel
          choices={STEP_CHOICES}
          value={saved.outreach}
          onChange={(outreach) => changeSaved(saved.bbl, { outreach })}
        />
        <Checkbox
          label="Compare"
          checked={saved.isCompared}
          aria-describedby={refusals > 0 ? refusalId : undefined}
          onChange={(isChecked) => onCompare(saved, isChecked)}
        />
        <IconButton kind="quiet" icon="trash" label={`Remove ${saved.address}`} onClick={() => remove(saved)} />
        <div role="alert" id={refusalId} className="compare-full">
          {refusals > 0 && <p key={refusals}>You can compare {MOST_COMPARED} buildings. Untick one first.</p>}
        </div>
      </fieldset>
    </li>
  );
}

/** One line for each borough in the group: its cheap months, and how its rents moved. */
function timingHints({ month, buildings }: MonthGroup, details: DetailsByBbl): string[] {
  const hints = new Map<string, string>();
  for (const { bbl, borough } of buildings) {
    const detail = details.get(bbl);
    // Rent in public housing follows income, so the market says nothing about it.
    if (!isLoaded(detail) || isPublicHousing(detail)) continue;
    const hint = describeTiming({ borough, ...detail }, month);
    if (hint) hints.set(borough, hint);
  }
  return [...hints.values()];
}

function monthTitle(month: Day | null): string {
  if (month === null) return "No month yet";
  // Someone may still move in during the month that is under way.
  const hasPassed = month < firstOfMonth(todayInNewYork());
  return hasPassed ? `${formatMonth(month)}, which has passed` : formatMonth(month);
}

interface ShortlistPanelProps {
  buildings: Shortlist;
  details: DetailsByBbl;
}

/** The saved buildings by the month to move in, with what is known about that month. */
export function ShortlistPanel({ buildings, details }: ShortlistPanelProps) {
  const [writingBbl, setWritingBbl] = useState<string | null>(null);
  const [refused, setRefused] = useState({ bbl: "", times: 0 });
  const isFull = !canCompareMore(buildings);
  const setCompared = ({ bbl }: SavedBuilding, isCompared: boolean) => {
    if (isCompared && isFull) setRefused(({ times }) => ({ bbl, times: times + 1 }));
    else changeSaved(bbl, { isCompared });
  };
  const setWriting = (bbl: string, isWriting: boolean) => {
    setWritingBbl(isWriting ? bbl : null);
    focusInRow(bbl, isWriting ? "textarea" : ".saved-note .btn");
  };
  return (
    <>
      {groupByMonth(buildings).map((group) => (
        <section key={group.month} className="saved-month">
          <h2>
            {monthTitle(group.month)}{" "}
            <span className="soft">{countOf(group.buildings.length, "building", "buildings")}</span>
          </h2>
          {timingHints(group, details).map((hint) => (
            <p key={hint} className="note">
              {hint}
            </p>
          ))}
          <ul className="building-rows">
            {group.buildings.map((saved) => (
              <SavedRow
                key={saved.bbl}
                saved={saved}
                detail={details.get(saved.bbl)}
                isWriting={writingBbl === saved.bbl}
                onWritingChange={(isWriting) => setWriting(saved.bbl, isWriting)}
                refusals={isFull && refused.bbl === saved.bbl ? refused.times : 0}
                onCompare={setCompared}
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
