import type { Fact } from "../../components/FactList";
import { type Day, formatDay, formatMonth, formatMonthNumber } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import type {
  BuildingDetailResponse,
  BuildingListingItem,
  LowSeasonWindow,
  RentBenchmarkItem,
  RentTrendPoint,
} from "../../shared/types";
import { formatBeds } from "../explorer/search";
import { countOf } from "../lib/count";

const FEWEST_YEARS = 3;

const middleOf = (sorted: readonly number[]) => {
  const upper = Math.floor(sorted.length / 2);
  const lower = Math.ceil(sorted.length / 2) - 1;
  return Math.round(((sorted[lower] ?? 0) + (sorted[upper] ?? 0)) / 2);
};

/** The middle asking rent of each year, back to the last gap. Null when that leaves too few years to show a trend. */
export function yearlyRents(history: readonly RentTrendPoint[]): { firstYear: number; rents: number[] } | null {
  const rentsByYear = new Map<number, number[]>();
  for (const { month, medianAskingRent } of history) {
    if (medianAskingRent === null) continue;
    const year = Number(month.slice(0, 4));
    rentsByYear.set(year, [...(rentsByYear.get(year) ?? []), medianAskingRent]);
  }
  if (rentsByYear.size === 0) return null;
  const rents: number[] = [];
  let year = Math.max(...rentsByYear.keys());
  while (true) {
    const rentsOfYear = rentsByYear.get(year);
    if (!rentsOfYear) break;
    rents.unshift(middleOf(rentsOfYear.sort((one, other) => one - other)));
    year -= 1;
  }
  return rents.length >= FEWEST_YEARS ? { firstYear: year + 1, rents } : null;
}

const BENCHMARK_SIZES = [
  { beds: 0, label: "Studio", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rentStudio },
  { beds: 1, label: "1 bed", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rent1br },
  { beds: 2, label: "2 beds", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rent2br },
  { beds: 3, label: "3 beds", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rent3br },
] as const;

/** The middle asking rent of the borough for each size, with the voucher limit of the ZIP code below it. */
export function rentsBySize({ streetEasyAsking, hudZipSafmr }: BuildingDetailResponse["benchmarks"]): Fact[] {
  return BENCHMARK_SIZES.flatMap(({ label, rentOf }) => {
    const asking = rentOf(streetEasyAsking) ?? null;
    const limit = rentOf(hudZipSafmr) ?? null;
    if (asking === null && limit === null) return [];
    return {
      label,
      value: asking === null ? null : formatUsd(asking),
      note: limit === null ? undefined : `Voucher limit ${formatUsd(limit)}`,
    };
  });
}

function voucherLimitFor(beds: number, limits: RentBenchmarkItem) {
  // Only the voucher limits go up to 4 beds, so the table above stops at 3.
  if (beds === 4) return limits.rent4br;
  return BENCHMARK_SIZES.find((size) => size.beds === beds)?.rentOf(limits) ?? null;
}

/** How a rent stands to the voucher limit of its ZIP code. It never says that a home qualifies. */
export function compareWithLimit(rent: number | null, beds: number | null, limits: RentBenchmarkItem | null) {
  if (rent === null || beds === null || limits === null) return null;
  const limit = voucherLimitFor(beds, limits);
  if (limit === null) return null;
  if (rent === limit) return "The same as the voucher limit";
  return `${formatUsd(Math.abs(rent - limit))} ${rent < limit ? "under" : "over"} the voucher limit`;
}

/** The census survey writes 3,501 for every middle rent above $3,500. */
const ACS_TOP_RENT = 3500;

const describeRentPaid = (rent: number): string =>
  rent > ACS_TOP_RENT ? `more than ${formatUsd(ACS_TOP_RENT)}` : formatUsd(rent);

/** Where the figures come from, each with its kind, place and date. */
export function benchmarkSources(
  { acsRentPaid, streetEasyAsking, hudZipSafmr }: BuildingDetailResponse["benchmarks"],
  borough: string,
) {
  // StreetEasy dates its figures by month, as "2026-11".
  const month = streetEasyAsking?.asOfPeriod;
  const sources = [
    streetEasyAsking && {
      words: `Middle asking rent in ${borough}${month ? `, ${formatMonth(`${month}-01`)}` : ""}, from StreetEasy. Its 3 beds include larger homes.`,
      href: streetEasyAsking.sourceUrl,
    },
    hudZipSafmr && {
      words: `Voucher limit for ZIP code ${hudZipSafmr.geoKey}, ${hudZipSafmr.fiscalYear}, from the federal housing department (HUD). It includes utilities, and the housing agency sets the final amount.`,
      href: hudZipSafmr.sourceUrl,
    },
    acsRentPaid?.rentAll && {
      words: `Middle rent paid in the few blocks around this building (its census tract): ${describeRentPaid(acsRentPaid.rentAll)}, from the ${acsRentPaid.fiscalYear} census survey. That covers homes of all sizes and long-term tenants, so new leases usually cost more.`,
      href: acsRentPaid.sourceUrl,
    },
  ];
  return sources.filter((source) => !!source);
}

export const describeSeason = ({ borough, startMonth, endMonth, sampleYears }: LowSeasonWindow): string =>
  `Asking rents in ${borough} are usually lower from ${formatMonthNumber(startMonth)} to ${formatMonthNumber(endMonth)}, going by ${sampleYears} years.`;

type Opening = Pick<BuildingListingItem, "availableImmediate" | "availableDate" | "moveOutDate">;

/** When a home opens, as far as the listing says. */
export function describeOpening({ availableImmediate, availableDate, moveOutDate }: Opening, today: Day): string {
  if (availableImmediate || (availableDate && availableDate <= today)) return "Free now";
  if (availableDate) return `Opens ${formatDay(availableDate)}`;
  return moveOutDate ? `Tenant leaves ${formatDay(moveOutDate)}` : "Opening day not stated";
}

export function describeSize({ beds, baths, sqft }: BuildingListingItem): string {
  const parts = [
    beds === null ? "Size not stated" : formatBeds(beds),
    baths !== null && countOf(baths, "bath", "baths"),
    sqft !== null && countOf(sqft, "sq ft", "sq ft"),
  ];
  return parts.filter(Boolean).join(", ");
}
