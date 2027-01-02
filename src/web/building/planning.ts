import { countOf } from "../../lib/count";
import { type Day, firstOfMonth, formatMonth, formatMonthNumber } from "../../lib/days";
import type { BuildingDetailResponse, BuildingListingItem, RentTrendPoint } from "../../shared/types";
import { describeSeason } from "./rents";

/** The day a home opens, or its tenant leaves, when that is still ahead. */
function dayAhead({ availableDate, moveOutDate, availableImmediate }: BuildingListingItem, today: Day): Day | null {
  const day = availableDate ?? moveOutDate;
  return !availableImmediate && day && day > today ? day : null;
}

/** "3 homes listed. 1 opens by the end of March 2027, 1 opens after that", as far as the listings say. */
export function describeOpenings(homes: readonly BuildingListingItem[], moveIn: Day | null, today: Day): string {
  if (homes.length === 0) return "Nothing listed now";
  const listed = `${countOf(homes.length, "home", "homes")} listed`;
  const daysAhead = homes.map((home) => dayAhead(home, today)).filter((day) => day !== null);
  if (daysAhead.length === 0) return listed;
  if (!moveIn) return `${listed}. ${countOf(daysAhead.length, "opens", "open")} later`;
  const inTime = daysAhead.filter((day) => day < firstOfMonth(moveIn, 1)).length;
  const after = daysAhead.length - inTime;
  const parts = [
    inTime > 0 && `${countOf(inTime, "opens", "open")} by the end of ${formatMonth(moveIn)}`,
    after > 0 && `${countOf(after, "opens", "open")} after that`,
  ];
  return `${listed}. ${parts.filter(Boolean).join(", ")}`;
}

/** How asking rents in the borough moved in a year, by the last month that has a figure. */
function describeTrend(history: readonly RentTrendPoint[]): string | null {
  const last = history.filter(({ yoyChangePct }) => yoyChangePct !== null).at(-1);
  if (!last || last.yoyChangePct === null) return null;
  const change = Math.abs(last.yoyChangePct).toFixed(1).replace(/\.0$/, "");
  // The history gives a month as "2026-11".
  const month = formatMonth(`${last.month.slice(0, 7)}-01`);
  if (change === "0") return `Asking rents stayed about the same in the year to ${month}.`;
  return `Asking rents ${last.yoyChangePct > 0 ? "rose" : "fell"} ${change}% in the year to ${month}.`;
}

type RentHints = Pick<BuildingDetailResponse, "lowSeason" | "rentHistory"> & { borough: string };

/** Whether the month is a cheap one in the borough, and how its rents have moved. */
export function describeTiming({ borough, lowSeason, rentHistory }: RentHints, moveIn: Day | null): string | null {
  const trend = describeTrend(rentHistory);
  if (!lowSeason) return trend && `${borough}: ${trend}`;
  const monthNumber = moveIn === null ? null : Number(moveIn.slice(5, 7));
  const isLow = monthNumber !== null && lowSeason.months.includes(monthNumber);
  const inSeason = isLow ? ` ${formatMonthNumber(monthNumber)} is one of those months.` : "";
  return `${describeSeason(lowSeason)}${inSeason}${trend ? ` ${trend}` : ""}`;
}
