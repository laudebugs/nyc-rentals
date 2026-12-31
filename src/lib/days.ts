/** A calendar day as "2027-01-04". Days are compared as text and never shift with the time zone. */
export type Day = string;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;
const MS_PER_DAY = 86_400_000;

const utc = (day: Day) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date): Day => date.toISOString().slice(0, 10);
const monthName = (monthIndex: number) => MONTHS[monthIndex] ?? "";

/** "4 January 2027" */
export function formatDay(day: Day): string {
  const date = utc(day);
  return `${date.getUTCDate()} ${monthName(date.getUTCMonth())} ${date.getUTCFullYear()}`;
}

/** "4 Jan", for a column or a strip. */
export function formatShortDay(day: Day): string {
  const date = utc(day);
  return `${date.getUTCDate()} ${monthName(date.getUTCMonth()).slice(0, 3)}`;
}

/** "January" for 1. */
export const formatMonthNumber = (month: number): string => monthName(month - 1);

export function addDays(day: Day, count: number): Day {
  return toDay(new Date(utc(day).getTime() + count * MS_PER_DAY));
}

/** The first day of the month that is `monthsAway` from the month of `day`. */
export function firstOfMonth(day: Day, monthsAway = 0): Day {
  const date = utc(day);
  return toDay(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + monthsAway, 1)));
}

export function formatMonth(day: Day): string {
  const date = utc(day);
  return `${monthName(date.getUTCMonth())} ${date.getUTCFullYear()}`;
}

/** The weeks of a month, Monday first. Places outside the month are null. */
export function weeksOfMonth(day: Day): (Day | null)[][] {
  const first = firstOfMonth(day);
  const blanksBefore = (utc(first).getUTCDay() + 6) % 7;
  const dayCount = utc(addDays(firstOfMonth(day, 1), -1)).getUTCDate();
  const places: (Day | null)[] = [
    ...Array<null>(blanksBefore).fill(null),
    ...Array.from({ length: dayCount }, (_, index) => addDays(first, index)),
  ];
  while (places.length % 7 !== 0) places.push(null);
  return Array.from({ length: places.length / 7 }, (_, week) => places.slice(week * 7, week * 7 + 7));
}

/** Reads "4 January 2027", "Jan 4, 2027" or "2027-01-04". Gives null for anything else, such as 31 February. */
export function readDay(text: string): Day | null {
  const words = text.trim().toLowerCase();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(words);
  if (iso) return realDay(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const dayFirst = /^(\d{1,2})\s+([a-z]{3,})\.?,?\s+(\d{4})$/.exec(words);
  const monthFirst = /^([a-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(words);
  if (dayFirst) return realDay(Number(dayFirst[3]), monthIndexOf(dayFirst[2] ?? ""), Number(dayFirst[1]));
  if (monthFirst) return realDay(Number(monthFirst[3]), monthIndexOf(monthFirst[1] ?? ""), Number(monthFirst[2]));
  return null;
}

const monthIndexOf = (word: string) => MONTHS.findIndex((month) => month.toLowerCase().startsWith(word));

function realDay(year: number, monthIndex: number, dayOfMonth: number): Day | null {
  const date = new Date(Date.UTC(year, monthIndex, dayOfMonth));
  const isReal = date.getUTCMonth() === monthIndex && date.getUTCDate() === dayOfMonth;
  return isReal ? toDay(date) : null;
}

/** Reads "6:30 pm", "6pm" or "18:30" as "18:30". Gives null for anything else. */
export function readTime(text: string): string | null {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(text.trim());
  if (!match) return null;
  const half = match[3]?.toLowerCase();
  // "6" alone could be morning or evening.
  if (!half && !match[2]) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (minute > 59 || hour > 23 || (half && (hour < 1 || hour > 12))) return null;
  if (half) hour = (hour % 12) + (half === "pm" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** "18:30" as "6:30 pm" */
export function formatTime(time: string): string {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}
