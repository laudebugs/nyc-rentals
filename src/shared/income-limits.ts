/** The most people that the household filter and the table below count. */
export const LARGEST_HOUSEHOLD = 8;

/**
 * New York's area median income (AMI) in 2026 by household size, from 1 person to 8. Update it when HUD publishes new
 * limits, each spring. The re-rental notices of December 2026 state the first seven. The eighth follows HUD's rule:
 * 132% of the limit for four people at 50% of the median, rounded up to $50, and then doubled.
 */
const AREA_MEDIAN_INCOMES = [118_800, 135_700, 152_700, 169_600, 183_200, 196_800, 210_400, 223_900];

/** The most that a household may earn in a year for a home at this share of the median. Null for an unknown size. */
export function incomeLimit(householdSize: number, amiPercent: number): number | null {
  const median = AREA_MEDIAN_INCOMES[householdSize - 1];
  return median === undefined ? null : Math.round((median * amiPercent) / 100);
}
