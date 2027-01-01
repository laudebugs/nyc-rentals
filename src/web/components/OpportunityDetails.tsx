import { ExpansionPanel } from "../../components/ExpansionPanel";
import { type Fact, FactList } from "../../components/FactList";
import { Link } from "../../components/Link";
import { Tag } from "../../components/Tag";
import { formatDay } from "../../lib/days";
import { formatUsd } from "../../lib/money";
import { formatSpan } from "../../lib/span";
import { BAND_CEILINGS, findFit, type HouseholdNeed, homesThatFit } from "../../shared/affordable-fit";
import { incomeLimit } from "../../shared/income-limits";
import type { AffordableHome, AffordableOpportunityItem, LotteryShares } from "../../shared/types";
import { formatBeds } from "../explorer/search";
import { INCOME_BAND_TERMS } from "../terms/terms";

const BEDS_IN_COUNTS = [
  ["studio", "Studio"],
  ["br1", "1 bed"],
  ["br2", "2 beds"],
  ["br3", "3 beds"],
  ["br4plus", "4 beds or more"],
] as const;

const SHARE_LABELS: Record<keyof LotteryShares, string> = {
  communityBoard: "People who live nearby",
  cityWorkers: "City workers and veterans",
  publicHousing: "People in public housing",
  seniors: "People of 62 or older",
  mobility: "People with a mobility disability",
  visionHearing: "People with a vision or hearing disability",
};

const peopleWords = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;
const homesWords = (count: number) => `${count} ${count === 1 ? "home" : "homes"}`;

/** Such as "Studio" or "1 bed to 3 beds". */
const bedsWords = (beds: readonly number[]): string => formatSpan(beds[0] ?? 0, beds.at(-1) ?? null, formatBeds);

/** Such as "1 bed for $1,800 a month". */
const homeWords = ({ beds, rentMin, rentMax }: Pick<AffordableHome, "beds" | "rentMin" | "rentMax">): string =>
  `${bedsWords(beds)} for ${formatSpan(rentMin, rentMax, formatUsd)} a month`;

/** All the homes as one, such as "Studio to 1 bed for $1,134 to $1,990 a month". */
function summaryOf(homes: readonly AffordableHome[]): string {
  const rentMin = Math.min(...homes.map((home) => home.rentMin));
  const rentMax = Math.max(...homes.map((home) => home.rentMax));
  const beds = homes.flatMap((home) => home.beds).sort((one, other) => one - other);
  return homeWords({ beds, rentMin, rentMax });
}

/** What the notice's limits mean for this household. Nothing until the person gave a household size and an income. */
export function FitLine({ opportunity, need }: OpportunityDetailsProps) {
  const { homes, openNow, waitingList, minAge, reservedFor, adaptedFor } = opportunity;
  if (homes.length === 0 || need.household === null || need.income === null) return null;
  const fit = findFit(opportunity, need);
  // The rows of the last search stay while the next one loads.
  if (fit === "no") return null;
  // The notice's text does not show reliably which home is which.
  const openQuestions = [
    openNow && waitingList && "is free now",
    (minAge !== null || reservedFor || adaptedFor) && "is kept for older or disabled people",
  ].filter(Boolean);
  return (
    <>
      {fit === "fits" ? (
        <span className="strong">Your size and income fit: {summaryOf(homesThatFit(homes, need))}</span>
      ) : (
        <span className="note">May fit. The notice gives one income range for several household sizes.</span>
      )}
      {openQuestions.length > 0 && (
        <span className="note">Check in the notice if that home {openQuestions.join(", and if it ")}.</span>
      )}
    </>
  );
}

function HomeLimits({ home, doesFit }: { home: AffordableHome; doesFit: boolean }) {
  const limits = home.households.map(({ sizeMin, sizeMax, incomeMin, incomeMax }) => ({
    label: sizeMin === sizeMax ? peopleWords(sizeMin) : `${sizeMin} to ${peopleWords(sizeMax)}`,
    value: formatSpan(incomeMin, incomeMax, formatUsd),
  }));
  return (
    <section>
      <h3>{homeWords(home)}</h3>
      {home.amiPercent !== null && <p className="note">Up to {home.amiPercent}% of the area median income</p>}
      {doesFit && <Tag kind="ok">Your size and income fit</Tag>}
      <FactList facts={limits} />
    </section>
  );
}

function lotterySections(opportunity: AffordableOpportunityItem, household: number | null) {
  const { bedroomUnits, amiUnits, communityBoard, lotteryShares, lotteryStartDate, lotteryEndDate } = opportunity;
  const sizes: Fact[] = BEDS_IN_COUNTS.flatMap(([key, label]) => {
    const count = bedroomUnits[key];
    return count ? { label, value: homesWords(count) } : [];
  });
  const bands: Fact[] = [...BAND_CEILINGS].reverse().flatMap(([band, percent]) => {
    const count = amiUnits[band];
    if (!count) return [];
    const limit = household === null ? null : incomeLimit(household, percent);
    return {
      label: INCOME_BAND_TERMS[band].label,
      value: homesWords(count),
      note:
        household === null || limit === null
          ? INCOME_BAND_TERMS[band].brief
          : `${peopleWords(household)}: up to ${formatUsd(limit)}`,
    };
  });
  const shares: Fact[] = (Object.keys(SHARE_LABELS) as Array<keyof LotteryShares>).flatMap((group) => {
    const percent = lotteryShares[group];
    if (!percent) return [];
    // The first digit of a board such as 208 is the borough's.
    const isLocal = group === "communityBoard" && communityBoard !== null;
    const label = isLocal ? `Community board ${Number(communityBoard.slice(1))} residents` : SHARE_LABELS[group];
    return { label, value: `${percent}%` };
  });
  const dates: Fact[] = [
    ...(lotteryStartDate ? [{ label: "Opened", value: formatDay(lotteryStartDate) }] : []),
    ...(lotteryEndDate ? [{ label: "Closes", value: formatDay(lotteryEndDate) }] : []),
  ];
  return [
    { title: "Sizes", facts: sizes },
    { title: "Highest yearly income", facts: bands },
    { title: "Kept for, or offered first to", facts: shares },
    { title: "Dates", facts: dates },
  ].filter(({ facts }) => facts.length > 0);
}

function NoticeDetails({ opportunity, need }: OpportunityDetailsProps) {
  const { homes, openNow, waitingList, noticePdfUrl } = opportunity;
  const fitting = new Set(homesThatFit(homes, need));
  const fittingFirst = [...fitting, ...homes.filter((home) => !fitting.has(home))];
  return (
    <ExpansionPanel
      title="Homes and income limits"
      summary={`${homes.length} ${homes.length === 1 ? "kind" : "kinds"}`}
    >
      <div className="opportunity-homes">
        {fittingFirst.map((home) => (
          <HomeLimits key={JSON.stringify(home)} home={home} doesFit={fitting.has(home)} />
        ))}
      </div>
      <p className="note">
        {openNow && waitingList && "Some of these homes are free now and some have only a waiting list. "}
        The lowest income may not apply if you have a housing voucher. There is also a limit on savings and property.{" "}
        {noticePdfUrl && <Link href={noticePdfUrl}>Read the notice</Link>}
      </p>
    </ExpansionPanel>
  );
}

interface OpportunityDetailsProps {
  opportunity: AffordableOpportunityItem;
  need: HouseholdNeed;
}

/** Everything the source says about a building's homes, closed at first. Nothing when it says no more than the row. */
export function OpportunityDetails({ opportunity, need }: OpportunityDetailsProps) {
  if (opportunity.homes.length > 0) return <NoticeDetails opportunity={opportunity} need={need} />;
  if (opportunity.pathwayKind !== "open-lottery") return null;
  const sections = lotterySections(opportunity, need.household);
  if (sections.length === 0) return null;
  const { totalAffordableUnits } = opportunity;
  return (
    <ExpansionPanel
      title="Homes and who they are for"
      summary={totalAffordableUnits === null ? undefined : homesWords(totalAffordableUnits)}
    >
      <div className="opportunity-homes">
        {sections.map(({ title, facts }) => (
          <section key={title}>
            <h3>{title}</h3>
            <FactList facts={facts} />
          </section>
        ))}
      </div>
      <p className="note">
        The city’s data gives no rents and no lowest incomes for lotteries. The lottery’s page has both.
      </p>
    </ExpansionPanel>
  );
}
