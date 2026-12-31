import type { Fact } from "../../components/FactList";
import { formatDay, formatMonth } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import type { BuildingDetailResponse, LowSeasonWindow, RentBenchmarkItem, RentTrendPoint } from "../../shared/types";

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
  const lastYear = Math.max(...rentsByYear.keys());
  const rents: number[] = [];
  let year = lastYear;
  for (let months = rentsByYear.get(year); months; months = rentsByYear.get(year)) {
    rents.unshift(middleOf(months.sort((one, other) => one - other)));
    year -= 1;
  }
  return rents.length >= FEWEST_YEARS ? { firstYear: year + 1, rents } : null;
}

const BENCHMARK_SIZES = [
  { label: "Studio", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rentStudio },
  { label: "1 bed", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rent1br },
  { label: "2 beds", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rent2br },
  { label: "3 beds", rentOf: (benchmark: RentBenchmarkItem | null) => benchmark?.rent3br },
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

/** How a rent stands to the voucher limit of its ZIP code. It never says that a home qualifies. */
export function compareWithLimit(rent: number | null, beds: number | null, limits: RentBenchmarkItem | null) {
  const limit = beds === null ? null : (BENCHMARK_SIZES[beds]?.rentOf(limits) ?? (beds === 4 ? limits?.rent4br : null));
  if (rent === null || !limit) return null;
  if (rent === limit) return "The same as the voucher limit";
  return `${formatUsd(Math.abs(rent - limit))} ${rent < limit ? "under" : "over"} the voucher limit`;
}

/** Where the figures come from, each with its kind, place and date. */
export function benchmarkSources(
  { acsRentPaid, streetEasyAsking, hudZipSafmr }: BuildingDetailResponse["benchmarks"],
  borough: string,
) {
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
      words: `People in ${borough} paid ${formatUsd(acsRentPaid.rentAll)} in the middle, from the ${acsRentPaid.fiscalYear} census survey. That covers homes of all sizes and long-term tenants, so new leases usually cost more.`,
      href: acsRentPaid.sourceUrl,
    },
  ];
  return sources.filter((source) => !!source);
}

const monthName = (month: number) => formatMonth(`2000-${String(month).padStart(2, "0")}-01`).replace(" 2000", "");

export const describeSeason = ({ borough, startMonth, endMonth, sampleYears }: LowSeasonWindow): string =>
  `Asking rents in ${borough} are usually lower from ${monthName(startMonth)} to ${monthName(endMonth)}, going by ${sampleYears} years.`;

/** When a home opens, as far as the listing says. */
export function describeOpening(home: {
  availableImmediate: boolean;
  availableDate: string | null;
  moveOutDate: string | null;
}) {
  if (home.availableImmediate) return "Free now";
  if (home.availableDate) return `Opens ${formatDay(home.availableDate)}`;
  return home.moveOutDate ? `Tenant leaves ${formatDay(home.moveOutDate)}` : "Opening day not stated";
}
