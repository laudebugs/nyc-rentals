const ZIP = /^\d{5}$/;
/** What people add after the street, which building addresses do not hold. */
const PLACE_AT_END =
  /[\s,]+(?:manhattan|bronx|the bronx|brooklyn|queens|staten island|new york(?: city)?|nyc?|usa|united states|\d{5}(?:-\d{4})?)[\s,.]*$/;

function withoutPlace(text: string): string {
  const shorter = text.replace(PLACE_AT_END, "");
  return shorter === text ? text : withoutPlace(shorter);
}

interface AddressWord {
  text: string;
  /** A house number counts only when it is whole: "2 Gold" is not "200 Gold". */
  isWhole: boolean;
}

/** "45 W 44th St, New York" as 45, w, 44 and st: each must begin a word of the address, whatever is spelled out. */
export function readAddressWords(text: string): AddressWord[] {
  const words = withoutPlace(text.toLowerCase().trim())
    .split(/[\s,.]+/)
    .filter(Boolean);
  return words.map((word, position) => ({
    text: word.replace(/^(\d+)(?:st|nd|rd|th)$/, "$1"),
    isWhole: position === 0 && words.length > 1 && /^[\d-]+$/.test(word),
  }));
}

/** Keeps the rows whose `addressSql` holds every word of `text`, or whose ZIP code it is. */
export function appendAddressSearch(
  text: string,
  { addressSql, zipSql }: { addressSql: string; zipSql: string },
  clauses: string[],
  binds: unknown[],
): void {
  const zip = text.trim();
  if (ZIP.test(zip)) {
    clauses.push(`${zipSql} = ?`);
    binds.push(zip);
    return;
  }
  // `instr` takes text of any length and has no wildcards. D1 refuses a LIKE pattern over 50 bytes.
  for (const word of readAddressWords(text)) {
    clauses.push(`instr(' ' || LOWER(${addressSql}) || ' ', ?) > 0`);
    binds.push(word.isWhole ? ` ${word.text} ` : ` ${word.text}`);
  }
}
