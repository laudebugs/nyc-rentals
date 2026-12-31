/** Words that stay in capitals, such as the state and the part of town in "45 St NE, NY 11201". */
const KEPT_IN_CAPITALS = new Set(["NY", "NYC", "NE", "NW", "SE", "SW", "II", "III", "IV", "LLC", "LP"]);

/** "222 EAST 44TH STREET" as "222 East 44th Street". */
export function formatAddress(address: string | null): string {
  if (!address?.trim()) return "Address not stated";
  return formatCapitals(address);
}

/** City records hold names and addresses in capitals. Text with small letters was written by a person, who knew better. */
export function formatCapitals(words: string): string {
  if (/[a-z]/.test(words)) return words.trim();
  return words
    .trim()
    .split(/\s+/)
    .map((word) =>
      KEPT_IN_CAPITALS.has(word.replace(/\W/g, "")) ? word : word.toLowerCase().replace(/(^|[-'(/])[a-z]/g, upper),
    )
    .join(" ");
}

const upper = (letters: string) => letters.toUpperCase();
