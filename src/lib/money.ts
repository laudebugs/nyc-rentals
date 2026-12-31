const HIGHEST_RENT = 50_000;
const HIGHEST_INCOME = 1_000_000;

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

/** Reads a monthly rent such as "$3,500", "3500" or "3.5k". Gives null for anything else. */
export const readRent = (text: string): number | null => readAmount(text, HIGHEST_RENT);

/** Reads what a household earns in a year, written like a rent. */
export const readIncome = (text: string): number | null => readAmount(text, HIGHEST_INCOME);

function readAmount(text: string, highest: number): number | null {
  const match = /^\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?$/i.exec(text.trim());
  if (!match?.[1]) return null;
  const amount = Number(match[1].replaceAll(",", "")) * (match[2] ? 1000 : 1);
  return amount > 0 && amount <= highest ? Math.round(amount) : null;
}
