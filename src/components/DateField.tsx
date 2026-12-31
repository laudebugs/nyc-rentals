import { type KeyboardEvent, useId, useState } from "react";
import { addDays, type Day, firstOfMonth, formatDay, formatMonth, weeksOfMonth } from "../lib/days";
import { focusAfterRedraw, keepFocus } from "./focus-after-redraw";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { usePopup } from "./usePopup";

interface DateFieldProps {
  label: string;
  value: Day | null;
  onChange: (day: Day) => void;
  /** Earlier days are struck through. */
  earliest: Day;
  today: Day;
  help?: string;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAYS_BY_KEY: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** A day from a calendar. */
export function DateField({ label, value, onChange, earliest, today, help }: DateFieldProps) {
  const id = useId();
  const { isOpen, toggle, closeAndFocusButton, boxProps } = usePopup();
  return (
    <div className="field">
      <span className="label" id={`${id}-label`}>
        {label}
      </span>
      <div className="pop" {...boxProps}>
        <button
          type="button"
          className="input"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-labelledby={`${id}-label ${id}-day`}
          aria-describedby={help ? `${id}-help` : undefined}
          onClick={toggle}
        >
          <Icon name="calendar" />
          <span className="grow" id={`${id}-day`}>
            {value ? formatDay(value) : "Choose a day"}
          </span>
        </button>
        {isOpen && (
          <div className="float cal-panel" role="dialog" aria-label="Choose a day">
            <Calendar
              value={value}
              earliest={earliest}
              today={today}
              onPick={(day) => {
                onChange(day);
                closeAndFocusButton();
              }}
            />
          </div>
        )}
      </div>
      {help && (
        <p className="say" id={`${id}-help`}>
          {help}
        </p>
      )}
    </div>
  );
}

interface CalendarProps {
  value: Day | null;
  earliest: Day;
  today: Day;
  onPick: (day: Day) => void;
}

function Calendar({ value, earliest, today, onPick }: CalendarProps) {
  const [month, setMonth] = useState(firstOfMonth(value ?? earliest));
  const isFirstMonth = month <= firstOfMonth(earliest);
  const isInMonth = (day: Day | null) => day !== null && firstOfMonth(day) === month;
  // One day takes the Tab key: the chosen one, or the first that can be chosen.
  const firstOpenDay = month < earliest ? earliest : month;
  const tabStop = value && value >= earliest && isInMonth(value) ? value : firstOpenDay;

  const moveByKey = (event: KeyboardEvent<HTMLTableElement>) => {
    const step = DAYS_BY_KEY[event.key];
    const day = event.target instanceof HTMLElement ? event.target.dataset.day : undefined;
    if (!step || !day) return;
    event.preventDefault();
    const next = addDays(day, step);
    if (next < earliest) return;
    const table = event.currentTarget;
    setMonth(firstOfMonth(next));
    focusAfterRedraw(() => table.querySelector<HTMLElement>(`[data-day="${next}"]`));
  };

  return (
    <>
      <div className="cal-head">
        <IconButton
          label="Month before"
          icon="left"
          kind="quiet"
          disabled={isFirstMonth}
          onClick={(event) => {
            setMonth(firstOfMonth(month, -1));
            keepFocus(event.currentTarget);
          }}
        />
        <span className="strong" aria-live="polite">
          {formatMonth(month)}
        </span>
        <IconButton label="Month after" icon="right" kind="quiet" onClick={() => setMonth(firstOfMonth(month, 1))} />
      </div>
      <table className="cal" aria-label={formatMonth(month)} onKeyDown={moveByKey}>
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday} scope="col" abbr={weekday}>
                {weekday.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOfMonth(month).map((week) => (
            <tr key={week.find(isInMonth)}>
              {week.map((day, column) => (
                <td key={day ?? WEEKDAYS[column]}>
                  {day && (
                    <button
                      type="button"
                      data-day={day}
                      aria-label={formatDay(day)}
                      aria-pressed={day === value}
                      aria-current={day === today ? "date" : undefined}
                      tabIndex={day === tabStop ? 0 : -1}
                      disabled={day < earliest}
                      onClick={() => onPick(day)}
                    >
                      {Number(day.slice(8))}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
