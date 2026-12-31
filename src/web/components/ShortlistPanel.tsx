import { useState } from "react";
import { Button } from "../../components/Button";
import { Checkbox } from "../../components/Checkbox";
import { IconButton } from "../../components/IconButton";
import { Link } from "../../components/Link";
import { NoteField } from "../../components/NoteField";
import { Select } from "../../components/Select";
import { type Day, firstOfMonth, formatMonth } from "../../lib/days";
import type { BuildingDetailResponse } from "../../shared/types";
import { describeOpenings, describeTiming } from "../building/planning";
import { countOf } from "../lib/count";
import { todayInNewYork } from "../lib/today";
import {
  canCompareMore,
  groupByMonth,
  MOST_COMPARED,
  type MonthGroup,
  OUTREACH_STEPS,
  type SavedBuilding,
  type Shortlist,
} from "../state/shortlist";
import type { DetailsByBbl } from "../state/useBuildingDetails";
import { changeSaved, removeSaved } from "../state/useShortlist";
import { MoveInSelect } from "./MoveInSelect";

const MOST_NOTE_CHARACTERS = 500;
const STEP_CHOICES = OUTREACH_STEPS.map((step) => ({ value: step, label: step }));

function NoteOf({ saved }: { saved: SavedBuilding }) {
  const [isWriting, setIsWriting] = useState(false);
  if (isWriting) {
    return (
      <div className="saved-note">
        <NoteField
          label={`Your note about ${saved.address}`}
          value={saved.note}
          onChange={(note) => changeSaved(saved.bbl, { note })}
          mostCharacters={MOST_NOTE_CHARACTERS}
        />
        <Button onClick={() => setIsWriting(false)}>Done</Button>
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
        onClick={() => setIsWriting(true)}
      >
        {saved.note ? "Change the note" : "Add a note"}
      </Button>
    </div>
  );
}

interface SavedRowProps {
  saved: SavedBuilding;
  /** Undefined while it loads, and null when it did not. */
  detail: BuildingDetailResponse | null | undefined;
  onCompare: (saved: SavedBuilding, isCompared: boolean) => void;
}

function openingWords({ saved, detail }: Pick<SavedRowProps, "saved" | "detail">): string {
  if (detail === undefined) return "Looking for homes";
  if (detail === null) return "Its homes did not load";
  return describeOpenings(detail.listings, saved.moveIn, todayInNewYork());
}

function SavedRow({ saved, detail, onCompare }: SavedRowProps) {
  return (
    <li className="saved-row">
      <div className="saved-what">
        <Link href={`/?building=${saved.bbl}`} className="name">
          {saved.address}
        </Link>
        <span className="note">
          {saved.borough}. {openingWords({ saved, detail })}
        </span>
        <NoteOf saved={saved} />
      </div>
      <fieldset className="saved-plan">
        <legend className="sr">Your plan for {saved.address}</legend>
        <MoveInSelect saved={saved} hasVisibleLabel />
        <Select
          label="How far along"
          hasVisibleLabel
          choices={STEP_CHOICES}
          value={saved.outreach}
          onChange={(outreach) => changeSaved(saved.bbl, { outreach })}
        />
        <Checkbox label="Compare" checked={saved.isCompared} onChange={(isChecked) => onCompare(saved, isChecked)} />
        <IconButton
          kind="quiet"
          icon="trash"
          label={`Remove ${saved.address}`}
          onClick={() => removeSaved(saved.bbl)}
        />
      </fieldset>
    </li>
  );
}

/** One line for each borough in the group: its cheap months, and how its rents moved. */
function timingHints({ month, buildings }: MonthGroup, details: DetailsByBbl): string[] {
  const hints = new Map<string, string>();
  for (const { bbl, borough } of buildings) {
    const detail = details.get(bbl);
    const hint = detail && describeTiming({ borough, ...detail }, month);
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
  const [wasRefused, setWasRefused] = useState(false);
  const setCompared = ({ bbl }: SavedBuilding, isCompared: boolean) => {
    const isRefused = isCompared && !canCompareMore(buildings);
    setWasRefused(isRefused);
    if (!isRefused) changeSaved(bbl, { isCompared });
  };
  return (
    <>
      <div role="alert" className="compare-full">
        {wasRefused && <p>You can compare {MOST_COMPARED} buildings. Untick one first.</p>}
      </div>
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
              <SavedRow key={saved.bbl} saved={saved} detail={details.get(saved.bbl)} onCompare={setCompared} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
