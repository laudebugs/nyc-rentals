import { useState } from "react";
import { AmountField } from "../components/AmountField";
import { Checkbox } from "../components/Checkbox";
import { Chips } from "../components/Chips";
import { DateField } from "../components/DateField";
import { FilterTokens } from "../components/FilterTokens";
import { MultiSelect } from "../components/MultiSelect";
import { NoteField } from "../components/NoteField";
import { RadioGroup } from "../components/RadioGroup";
import { SearchField } from "../components/SearchField";
import { Select } from "../components/Select";
import { Switch } from "../components/Switch";
import { TextField } from "../components/TextField";
import { TimeField } from "../components/TimeField";
import { TypedDateField } from "../components/TypedDateField";
import { Part, Samples } from "./parts";
import { SAMPLE_DAY, SAMPLE_HOMES } from "./sample-data";

const AREAS = [...new Set(SAMPLE_HOMES.map((home) => home.area))].sort().map((area) => ({
  value: area,
  label: area,
  note: String(SAMPLE_HOMES.filter((home) => home.area === area).length),
}));
/** "250 West 50 St, 08J" without the apartment. */
const buildingOf = (address: string) => address.split(", ")[0] ?? address;
const AREA_BY_BUILDING = new Map(SAMPLE_HOMES.map((home) => [buildingOf(home.address), home.area]));
const BUILDINGS = [...AREA_BY_BUILDING].map(([building, area]) => ({
  value: building,
  label: building,
  detail: area,
  tag: { icon: "building" as const, word: "Building" },
}));
const ORDERS = [
  { value: "new", label: "Newest first" },
  { value: "low", label: "Lowest rent" },
  { value: "soon", label: "Opens soonest" },
  { value: "walk", label: "Shortest walk to a train" },
];
const WAYS = [
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "form", label: "Their form" },
];
const SIZES = [
  { value: 0, label: "Studio" },
  { value: 1, label: "1 bed" },
  { value: 2, label: "2 beds" },
  { value: 3, label: "3 beds or more" },
];
const MOST_SUGGESTIONS = 6;

const ignore = () => {};

function TextFieldStates() {
  return (
    <Part title="TextField">
      <div className="field-grid">
        <TextField label="Empty" value="" placeholder="Your name" onChange={ignore} />
        <TextField label="Filled, with help" value="Alex" help="As the manager will see it." onChange={ignore} />
        <TextField label="Wrong" value="Alex@" error="Write a full email address." onChange={ignore} />
        <TextField label="Right" value="alex@example.com" success="Checked" onChange={ignore} />
        <TextField label="Off" value="Alex" disabled onChange={ignore} />
        <TextField
          label="Very long"
          value="Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft"
          onChange={ignore}
        />
      </div>
    </Part>
  );
}

export function Fields() {
  const [words, setWords] = useState("");
  const [order, setOrder] = useState("new");
  const [areas, setAreas] = useState(["Chelsea", "Midtown West"]);
  const [rent, setRent] = useState<number | null>(3500);
  const [income, setIncome] = useState<number | null>(null);
  const [day, setDay] = useState<string | null>("2027-02-01");
  const [typedDay, setTypedDay] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>("18:30");
  const [note, setNote] = useState("");
  const suggestions = BUILDINGS.filter(({ label }) => label.toLowerCase().includes(words.trim().toLowerCase()));
  return (
    <>
      <TextFieldStates />
      <Part title="Fields that work" note="Choices act at once. There is no Apply button.">
        <div className="field-grid">
          <SearchField
            label="Find a place"
            placeholder="Address"
            words={words}
            onWordsChange={setWords}
            suggestions={suggestions.slice(0, MOST_SUGGESTIONS)}
            onPick={setWords}
            nothingFoundText="Nothing found. Try a street name."
          />
          <Select label="Order" name="order" hasVisibleLabel choices={ORDERS} value={order} onChange={setOrder} />
          <MultiSelect
            label="Areas"
            name="area"
            hasVisibleLabel
            choices={AREAS}
            values={areas}
            onChange={setAreas}
            emptyText="Any area"
          />
          <AmountField label="Rent up to" value={rent} onChange={setRent} help="Before any discount. 3.5k works too." />
          <AmountField label="Household income" value={income} onChange={setIncome} per="year" />
          <DateField
            label="Move in on"
            value={day}
            onChange={setDay}
            earliest={SAMPLE_DAY}
            today={SAMPLE_DAY}
            help="Earliest day is today."
          />
          <TypedDateField label="Move in on, typed" value={typedDay} onChange={setTypedDay} earliest={SAMPLE_DAY} />
          <TimeField label="Viewing time" value={time} onChange={setTime} />
          <NoteField
            label="Your note"
            value={note}
            onChange={setNote}
            mostCharacters={240}
            placeholder="What did you notice?"
          />
        </div>
      </Part>
      <Part title="FilterTokens" note="Each one can be removed on its own.">
        <FilterTokens
          emptyText="No area chosen, so all of them show."
          tokens={areas.map((area) => ({
            id: area,
            label: area,
            onRemove: () => setAreas(areas.filter((other) => other !== area)),
          }))}
        />
      </Part>
      <Choices />
    </>
  );
}

function Choices() {
  const [hasPets, setHasPets] = useState(true);
  const [way, setWay] = useState("email");
  const [isWatching, setIsWatching] = useState(true);
  const [sizes, setSizes] = useState([1]);
  return (
    <Part title="Checkbox, RadioGroup, Switch and Chips">
      <Samples>
        <div>
          <Checkbox label="Pets allowed" checked={hasPets} onChange={setHasPets} />
          <Checkbox label="Some of these" checked={false} isMixed onChange={ignore} />
          <Checkbox label="Not known for this home" checked={false} disabled onChange={ignore} />
        </div>
        <RadioGroup label="How to reach you" choices={WAYS} value={way} onChange={setWay} />
        <Switch label="Tell me about new homes here" isOn={isWatching} onChange={setIsWatching} />
        <Chips label="Size" choices={SIZES} values={sizes} onChange={setSizes} />
      </Samples>
    </Part>
  );
}
