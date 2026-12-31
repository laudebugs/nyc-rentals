/** The numbers a field offers: a few for an empty field, and more that fit once somebody types. */
export interface NumberChoices {
  usual: readonly number[];
  others: readonly number[];
}

const MOST_SUGGESTIONS = 8;

const steps = (from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, index) => from + index * step);

export const RENTS: NumberChoices = {
  usual: [1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000],
  others: [...steps(500, 9900, 100), ...steps(10_000, 30_000, 1000)],
};
export const INCOMES: NumberChoices = {
  usual: [30_000, 40_000, 50_000, 60_000, 80_000, 100_000, 120_000, 150_000],
  others: [...steps(10_000, 195_000, 5000), ...steps(200_000, 500_000, 25_000)],
};
export const FLOORS: NumberChoices = { usual: [2, 4, 6, 10, 15, 20, 30, 40], others: steps(1, 100, 1) };
export const HOMES: NumberChoices = {
  usual: [3, 6, 10, 20, 50, 100, 200, 500],
  others: [...steps(5, 95, 5), ...steps(100, 950, 50), ...steps(1000, 5000, 500)],
};

/** Up to eight numbers that begin with the typed digits, shown lowest first: "35" gives 3,500. Text such as "3.5k" says enough alone. */
export function suggestNumbers(text: string, { usual, others }: NumberChoices): number[] {
  const digits = text.replace(/[$,\s]/g, "");
  if (digits === "") return [...usual];
  if (!/^\d+$/.test(digits)) return [];
  const fitting = [...new Set([...usual, ...others])].filter((number) => String(number).startsWith(digits));
  const isAlreadyTyped = fitting.length === 1 && String(fitting[0]) === digits;
  // The usual numbers stand in front, so they are the ones kept when too many fit.
  const kept = fitting.slice(0, MOST_SUGGESTIONS);
  return isAlreadyTyped ? [] : kept.sort((one, other) => one - other);
}
