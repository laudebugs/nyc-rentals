/** Reads and writes the values of the address bar. A value that is not allowed counts as no value. */

export type QueryValues = Readonly<Record<string, string | number | boolean | undefined>>;

export function knownValue(value: unknown, known: readonly string[]): string | undefined {
  return known.find((item) => item === String(value));
}

export function wholeNumber(value: unknown, most: number): number | undefined {
  const number = typeof value === "string" && value.trim() === "" ? Number.NaN : Number(value);
  return Number.isInteger(number) && number >= 0 && number <= most ? number : undefined;
}

export const flag = (value: unknown): true | undefined => (value === true || value === "true" ? true : undefined);

/** Text may arrive as a number: the router reads `?q=10036` as one. */
export const text = (value: unknown): string | undefined =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() || undefined : undefined;

/** Drops the keys without a value, so the address bar stays short and two equal searches look equal. */
export function withoutBlanks<Fields extends object>(fields: Fields): Fields {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Fields;
}

/** The query of an API request, without the values that are not set. */
export function toQuery(values: QueryValues): URLSearchParams {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query;
}
