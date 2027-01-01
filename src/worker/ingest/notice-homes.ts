import { incomeLimit } from "../../shared/income-limits";
import type { AffordableHome, HouseholdLimit } from "../../shared/types";

/** Everything before these words is prose, which also names sizes and shares of the median. */
const TABLE_INTRODUCTION = /listed\s+in\s+the\s+table\s+below/i;
/** No rent is this high and no yearly income or asset limit is this low, so the amount tells which one it is. */
const RENT_CEILING = 10_000;

const AMOUNT = String.raw`\d{1,3}(?:,\s?\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const DASH = String.raw`\s*[-–]\s*`;
const TABLE_PART = new RegExp(
  [
    String.raw`(?<percent>\d{2,3})\s*%\s*(?:AREA|AMI)`,
    String.raw`(?<fewestPeople>\d{1,2})(?:${DASH}(?<mostPeople>\d{1,2}))?\s*(?:persons?|people)\b`,
    String.raw`(?:(?<fewestBeds>Studio|\d)${DASH})?(?<mostBeds>\d)\s*[-–]?\s*(?:bedrooms?|BR)\b`,
    "(?<studio>Studio)",
    String.raw`\$\s*(?<least>${AMOUNT})(?:${DASH}\$?\s*(?<most>${AMOUNT}))?`,
  ].join("|"),
  "gi",
);

const readAmount = (text: string): number => Math.round(Number(text.replace(/[,\s]/g, "")));

function readBeds({ fewestBeds, mostBeds, studio }: Record<string, string | undefined>): number[] {
  if (studio) return [0];
  const most = Number(mostBeds);
  if (fewestBeds === undefined) return [most];
  const fewest = /studio/i.test(fewestBeds) ? 0 : Number(fewestBeds);
  return Array.from({ length: most - fewest + 1 }, (_, index) => fewest + index);
}

/** The share of the median whose published limit is this highest income. It also works where two tables run together. */
function matchPercent({ sizeMax, incomeMax }: HouseholdLimit, statedPercents: ReadonlySet<number>): number | null {
  return [...statedPercents].find((percent) => incomeLimit(sizeMax, percent) === incomeMax) ?? null;
}

/**
 * Reads the homes in the table of a re-rental notice: sizes, rent, and the income range for each household size.
 * A PDF gives up its cells in an odd order, such as all household sizes of a home and then all their incomes, or two
 * tables line by line. So this goes by what each part is, and not by columns. Null when the parts do not add up.
 *
 *     60% AREA MEDIAN INCOME (AMI)
 *     1 Bedroom $1,800 $101,760 1 Person $65,418 - $71,280 N/A
 *     2 People $65,418 - $81,420
 */
export function parseNoticeHomes(noticeText: string): AffordableHome[] | null {
  const tableStart = noticeText.search(TABLE_INTRODUCTION);
  if (tableStart < 0) return null;

  const homes: AffordableHome[] = [];
  const statedPercents = new Set<number>();
  let headingPercent: number | null = null;
  let beds: number[] = [];
  /** "Studio, 1BR, 2BR" is one home. A size after a rent or an income starts the next one. */
  let isBedListOpen = false;
  let areBedsNew = false;
  /** Each rent belongs to one home, so a home without its own shows that the table was misread. */
  let unusedRent: { rentMin: number; rentMax: number } | null = null;
  const waitingSizes: Array<Pick<HouseholdLimit, "sizeMin" | "sizeMax">> = [];

  for (const { groups = {} } of noticeText.slice(tableStart).matchAll(TABLE_PART)) {
    if (groups.percent) {
      headingPercent = Number(groups.percent);
      statedPercents.add(headingPercent);
    } else if (groups.fewestPeople) {
      const sizeMin = Number(groups.fewestPeople);
      waitingSizes.push({ sizeMin, sizeMax: Number(groups.mostPeople ?? sizeMin) });
    } else if (groups.least) {
      const least = readAmount(groups.least);
      const most = readAmount(groups.most ?? groups.least);
      if (most < RENT_CEILING) {
        unusedRent = { rentMin: least, rentMax: most };
        isBedListOpen = false;
        continue;
      }
      // One large amount is the limit on what a household may own.
      if (groups.most === undefined) continue;

      const size = waitingSizes.shift();
      if (!size || least >= most) return null;
      const limit = { ...size, incomeMin: least, incomeMax: most };
      const amiPercent = matchPercent(limit, statedPercents) ?? headingPercent;
      // The lowest income follows from the rent, so rows that share it are about the same home.
      // A span of sizes is always a home of its own, for the waiting list.
      const knownHome = homes.find(
        ({ amiPercent: knownPercent, households: [first] }) =>
          knownPercent === amiPercent &&
          first?.incomeMin === limit.incomeMin &&
          first.sizeMin === first.sizeMax &&
          limit.sizeMin === limit.sizeMax,
      );
      if (knownHome) {
        // The cell with the size can come after the first rows of its home.
        if (areBedsNew) knownHome.beds = beds;
        if (!knownHome.households.some(({ sizeMin }) => sizeMin === limit.sizeMin)) knownHome.households.push(limit);
      } else {
        if (beds.length === 0 || !unusedRent) return null;
        homes.push({ beds, amiPercent, ...unusedRent, households: [limit] });
        unusedRent = null;
      }
      isBedListOpen = false;
      areBedsNew = false;
    } else {
      beds = isBedListOpen ? [...beds, ...readBeds(groups)] : readBeds(groups);
      isBedListOpen = true;
      areBedsNew = true;
    }
  }
  return homes.length > 0 && waitingSizes.length === 0 ? homes : null;
}

/** True when no income limit of the notice agrees with the app's table, as after HUD publishes new ones. */
export function hasOtherIncomeLimits(homes: readonly AffordableHome[]): boolean {
  return homes.every(({ amiPercent, households }) =>
    households.every(({ sizeMax, incomeMax }) => amiPercent !== null && incomeLimit(sizeMax, amiPercent) !== incomeMax),
  );
}
