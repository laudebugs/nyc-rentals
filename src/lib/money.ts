const HIGHEST_RENT = 50_000;

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

/** Reads a monthly rent such as "$3,500", "3500" or "3.5k". Gives null for anything else. */
export function readRent(text: string): number | null {
  const match = /^\$?\s*([\d,]+(?:\.\d+)?)\s*(k)?$/i.exec(text.trim());
  if (!match?.[1]) return null;
  const amount = Number(match[1].replaceAll(",", "")) * (match[2] ? 1000 : 1);
  return amount > 0 && amount <= HIGHEST_RENT ? Math.round(amount) : null;
}
