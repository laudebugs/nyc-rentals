import { type ReactNode, useState } from "react";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { Chips } from "../../components/Chips";
import { FilterTokens } from "../../components/FilterTokens";
import { SearchField } from "../../components/SearchField";
import { SubwayLines } from "../../components/SubwayLines";
import { useApplyAfterPause } from "../../components/useApplyAfterPause";
import { formatBeds } from "../../lib/beds";
import { FLOORS, HOMES } from "../../lib/number-suggestions";
import { signsOf } from "../../lib/subway";
import type { Suggestion } from "../../shared/types";
import {
  chosenFilters,
  type ExplorerSearch,
  MANAGER_SIZES,
  OPENINGS,
  readList,
  SUBWAY_LINES,
  writeList,
} from "../explorer/search";
import { FEWEST_LETTERS, useSuggestions } from "../lib/useSuggestions";
import { TermNote } from "../terms/TermNote";
import { INCOME_BAND_TERMS, INCOME_TERMS, PROGRAM_TERMS, RENTING_TERMS, SIZE_TERMS, type Term } from "../terms/terms";
import { AmountFilter, BedsFilter, BoroughFilter, CountFilter, OptionalSelect } from "./filter-fields";

const WALK_CHOICES = [3, 5, 10, 15].map((minutes) => ({ value: String(minutes), label: `${minutes} minutes` }));
const choicesOf = (labels: Readonly<Record<string, string>>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
/** Choices with the sign of each term and a few words on what it means. */
const explainedChoices = (terms: Readonly<Record<string, Term>>) =>
  Object.entries(terms).map(([value, { label, icon, brief }]) => ({ value, label, icon, detail: brief }));
/** Wide enough for the longest explanation on one line. */
const EXPLAINED_WIDTH = 340;
const TRAIN_CHOICES = SUBWAY_LINES.map((line) => ({
  value: line,
  label: line === "SIR" ? "Staten Island Railway" : `${line} train`,
  look: (
    <>
      <SubwayLines lines={[line]} /> {line === "SIR" ? "Staten Island Railway" : "train"}
    </>
  ),
}));

/** A chosen train keeps its sign. The other filters are words alone. */
const lookOfToken = (id: string, line: string | undefined) =>
  id === "line" && line ? (
    <>
      <SubwayLines lines={signsOf([line])} /> at the nearest station
    </>
  ) : undefined;

const YES_NO = [
  { value: "toRent", label: "Has homes to rent", icon: "key" },
  { value: "direct", label: RENTING_TERMS.direct.label, icon: RENTING_TERMS.direct.icon },
  { value: "voucher", label: RENTING_TERMS.voucher.label, icon: RENTING_TERMS.voucher.icon },
  { value: "contact", label: "Phone or email found", icon: "phone" },
  { value: "elevator", label: "Elevator", icon: "elevator" },
  { value: "newDeed", label: RENTING_TERMS.newDeed.label, icon: RENTING_TERMS.newDeed.icon },
] as const;
/** The choices above whose words may be new to somebody. */
const YES_NO_TERMS = [RENTING_TERMS.direct, RENTING_TERMS.voucher, RENTING_TERMS.newDeed];
const OWNER_CHOICES = Object.entries(SIZE_TERMS).map(([value, { label, icon }]) => ({ value, label, icon }));
type YesNoKey = (typeof YES_NO)[number]["value"];

interface FilterBarProps {
  /** The button that turns the search into an alert. */
  alertOffer: ReactNode;
  search: ExplorerSearch;
  onChange: (change: ExplorerSearch) => void;
  onClear: () => void;
  /** Runs for a suggestion picked from the list below the address box. */
  onPickSuggestion: (picked: Suggestion) => void;
  /** Grows with each "Clear all", which starts the fields afresh. */
  clearCount: number;
  /** The year of the federal rent limits, once the voucher filter has an answer. */
  voucherFiscalYear: number | null;
}

interface FieldsProps {
  search: ExplorerSearch;
  onChange: (change: ExplorerSearch) => void;
}

/** The filters people reach for first. */
function MainFields({ search, onChange }: FieldsProps) {
  return (
    <>
      <BoroughFilter value={search.borough} onChange={(borough) => onChange({ borough })} />
      <BedsFilter value={search.beds} onChange={(beds) => onChange({ beds })} />
      <div className="explained-chips">
        <Chips
          label="Who owns it"
          choices={OWNER_CHOICES}
          values={readList(search.owners)}
          onChange={(owners) => onChange({ owners: writeList(owners) })}
        />
        <TermNote about="Who owns it" terms={Object.values(SIZE_TERMS)} />
      </div>
    </>
  );
}

function MoreFields({ search, onChange }: FieldsProps) {
  const chosen = YES_NO.map(({ value }) => value).filter((key) => search[key]);
  const changeYesNo = (keys: YesNoKey[]) =>
    onChange(Object.fromEntries(YES_NO.map(({ value }) => [value, keys.includes(value) || undefined])));
  return (
    <>
      <div className="explained-chips">
        <Chips label="Only buildings that match" choices={YES_NO} values={chosen} onChange={changeYesNo} />
        <TermNote about="Only buildings that match" terms={YES_NO_TERMS} />
      </div>
      <div className="filter-fields">
        <AmountFilter label="Rent from" value={search.minRent} onChange={(minRent) => onChange({ minRent })} />
        <AmountFilter label="Rent up to" value={search.maxRent} onChange={(maxRent) => onChange({ maxRent })} />
        <OptionalSelect
          label="Opens"
          hasVisibleLabel
          anyText="Any time"
          value={search.opens}
          choices={choicesOf(OPENINGS)}
          onChange={(opens) => onChange({ opens })}
        />
        <OptionalSelect
          label="Walk to the subway"
          hasVisibleLabel
          anyText="Any distance"
          value={search.walk === undefined ? undefined : String(search.walk)}
          choices={WALK_CHOICES}
          onChange={(walk) => onChange({ walk: walk ? Number(walk) : undefined })}
        />
        <OptionalSelect
          label="Train at the nearest station"
          hasVisibleLabel
          anyText="Any train"
          value={search.line}
          choices={TRAIN_CHOICES}
          onChange={(line) => onChange({ line })}
        />
        <OptionalSelect
          label="Affordable homes"
          hasVisibleLabel
          anyText="Any building"
          value={search.affordable}
          choices={explainedChoices(PROGRAM_TERMS)}
          listMinWidth={EXPLAINED_WIDTH}
          labelNote={<TermNote about="Affordable homes" terms={Object.values(PROGRAM_TERMS)} />}
          onChange={(affordable) => onChange({ affordable })}
        />
        <OptionalSelect
          label="Homes set aside for"
          hasVisibleLabel
          anyText="Any income"
          value={search.band}
          choices={explainedChoices(INCOME_BAND_TERMS)}
          listMinWidth={EXPLAINED_WIDTH}
          labelNote={<TermNote about="Homes set aside for" terms={Object.values(INCOME_TERMS)} />}
          onChange={(band) => onChange({ band })}
        />
        <OptionalSelect
          label="Who manages it"
          hasVisibleLabel
          anyText="Any manager"
          value={search.manager}
          choices={choicesOf(MANAGER_SIZES)}
          onChange={(manager) => onChange({ manager })}
        />
        <CountFilter
          choices={FLOORS}
          label="Floors from"
          value={search.minFloors}
          onChange={(minFloors) => onChange({ minFloors })}
        />
        <CountFilter
          choices={FLOORS}
          label="Floors up to"
          value={search.maxFloors}
          onChange={(maxFloors) => onChange({ maxFloors })}
        />
        <CountFilter
          choices={HOMES}
          label="Homes from"
          value={search.minUnits}
          onChange={(minUnits) => onChange({ minUnits })}
        />
        <CountFilter
          choices={HOMES}
          label="Homes up to"
          value={search.maxUnits}
          onChange={(maxUnits) => onChange({ maxUnits })}
        />
      </div>
    </>
  );
}

/** The address box. It keeps its own draft, because the address bar changes only once typing pauses. */
function AddressSearch({ search, onChange, onPickSuggestion }: FieldsProps & Pick<FilterBarProps, "onPickSuggestion">) {
  const [draft, setDraft] = useState(search.q ?? "");
  const [lastAppliedQ, setLastAppliedQ] = useState(search.q);
  const { applyLater, cancel } = useApplyAfterPause((q: string) => onChange({ q: q.trim() || undefined }));
  const suggestions = useSuggestions(draft);
  // Another control may change the words, such as "Clear all".
  if (search.q !== lastAppliedQ) {
    setLastAppliedQ(search.q);
    if ((search.q ?? "") !== draft.trim()) setDraft(search.q ?? "");
  }
  return (
    <SearchField
      label="Address, ZIP code or manager"
      isLabelHidden
      placeholder="Address, ZIP or manager"
      frameClass="address-search"
      words={draft}
      onWordsChange={(words) => {
        setDraft(words);
        applyLater(words);
      }}
      suggestions={suggestions}
      fewestLetters={FEWEST_LETTERS}
      onPick={(picked) => {
        cancel();
        // The ZIP code is a search of its own. Every other kind goes somewhere and leaves the box empty.
        setDraft(picked.kind === "zip" ? picked.zipcode : "");
        onPickSuggestion(picked);
      }}
    />
  );
}

export function FilterBar({
  search,
  onChange,
  onClear,
  onPickSuggestion,
  clearCount,
  voucherFiscalYear,
  alertOffer,
}: FilterBarProps) {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const filters = chosenFilters(search);
  const fields = { search, onChange };
  return (
    <section className="filter-bar" aria-label="Filters">
      <div className="filter-row">
        <AddressSearch key={clearCount} {...fields} onPickSuggestion={onPickSuggestion} />
        <div className="wide-only filter-row">
          <MainFields {...fields} />
          <Button
            icon="filter"
            aria-expanded={isMoreOpen}
            aria-controls={isMoreOpen ? "more-filters" : undefined}
            onClick={() => setIsMoreOpen(!isMoreOpen)}
          >
            {isMoreOpen ? "Fewer filters" : "More filters"}
          </Button>
        </div>
        <Button className="phone-filters" icon="filter" aria-haspopup="dialog" onClick={() => setIsSheetOpen(true)}>
          Filters
        </Button>
      </div>
      {isMoreOpen && (
        <div id="more-filters" className="wide-only more-filters">
          <MoreFields key={clearCount} {...fields} />
        </div>
      )}
      <BottomSheet isOpen={isSheetOpen} title="Filters" onClose={() => setIsSheetOpen(false)}>
        {isSheetOpen && (
          <div className="more-filters">
            <MainFields {...fields} />
            <MoreFields key={clearCount} {...fields} />
          </div>
        )}
      </BottomSheet>
      <div className="filter-foot">
        {filters.length > 0 && (
          <FilterTokens
            tokens={filters.map(({ id, label, without }) => ({
              id,
              label,
              look: lookOfToken(id, search.line),
              onRemove: () => onChange(without),
            }))}
          >
            <Button kind="text" onClick={onClear}>
              Clear all
            </Button>
          </FilterTokens>
        )}
        {alertOffer}
      </div>
      {search.voucher && voucherFiscalYear !== null && (
        <p className="note">
          Shows rents within the federal limit for the ZIP code, fiscal year {voucherFiscalYear}, for{" "}
          {search.beds === undefined ? "1 bed" : formatBeds(search.beds).toLowerCase()}. Your housing agency sets the
          final amount.
        </p>
      )}
    </section>
  );
}
