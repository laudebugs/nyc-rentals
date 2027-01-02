import type { AffordableHome } from "../../shared/types";

interface RerentalFacts {
  rentMin: number | null;
  rentMax: number | null;
  incomeMin: number | null;
  incomeMax: number | null;
  /** Between pipes, such as |0|1|, as `bed_sizes` holds them. */
  bedSizes: string | null;
  minAge: number | null;
  adaptedFor: string | null;
}

/** Reads "1-Bedroom, Studio". */
function readBedWords(words: string): number[] {
  const numbered = [...words.matchAll(/(\d)\s*-?\s*bedroom/gi)].map(([, beds]) => Number(beds));
  return /studio/i.test(words) ? [0, ...numbered] : numbered;
}

/** Reads "$2,422.56 - $3,590.67". */
const readRents = (words: string): number[] =>
  [...words.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map(([amount]) => Math.round(Number(amount.replaceAll(",", ""))));

const ADAPTED_WORDS = [
  [/mobility/i, "mobility"],
  [/vision|hearing/i, "vision or hearing"],
] as const;

/** The smallest and largest value of a building, from its notice's homes, or else from NYCHDC's list, which can be out of date. */
export function summarizeHomes(
  homes: readonly AffordableHome[] | null,
  listed: Record<string, unknown>,
): RerentalFacts {
  const words = (key: string) => String(listed[key] ?? "");
  const limits = homes?.flatMap(({ households }) => households) ?? [];
  const rents = homes?.flatMap(({ rentMin, rentMax }) => [rentMin, rentMax]) ?? readRents(words("rent_range"));
  const beds = new Set(homes?.flatMap((home) => home.beds) ?? readBedWords(words("bedrooms_copy")));
  const sortedBeds = [...beds].sort((one, other) => one - other);
  const adaptedFor = ADAPTED_WORDS.flatMap(([pattern, name]) =>
    pattern.test(words("adaptation_copy")) ? name : [],
  ).join(" and ");
  return {
    rentMin: rents.length > 0 ? Math.min(...rents) : null,
    rentMax: rents.length > 0 ? Math.max(...rents) : null,
    incomeMin: limits.length > 0 ? Math.min(...limits.map(({ incomeMin }) => incomeMin)) : null,
    incomeMax: limits.length > 0 ? Math.max(...limits.map(({ incomeMax }) => incomeMax)) : null,
    bedSizes: sortedBeds.length > 0 ? `|${sortedBeds.join("|")}|` : null,
    minAge: Number.parseInt(words("age_restriction_copy"), 10) || null,
    adaptedFor: adaptedFor || null,
  };
}
