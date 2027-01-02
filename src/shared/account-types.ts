import type { Day } from "../lib/days";

export const ALERT_KINDS = ["search", "affordable", "saved"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export const FREQUENCIES = ["daily", "weekly"] as const;
export type EmailFrequency = (typeof FREQUENCIES)[number];

/** More homes than this, and the news of one day would say nothing. */
export const MOST_ALERT_HOMES = 500;
export const MOST_ALERTS = 10;
export const LONGEST_ALERT_NAME = 120;

/** What makes an alert. */
export interface NewAlert {
  kind: AlertKind;
  name: string;
  /** The filters as the API reads them. */
  query: string;
  /** The page of the app that shows the same homes. */
  page: string;
  tellsDrops: boolean;
}

export interface AlertItem extends NewAlert {
  alertId: string;
  isOn: boolean;
  /** Counts of the last 7 days. */
  newCount: number;
  dropCount: number;
  matchCount: number;
  lastNewsOn: Day | null;
}

export interface DeviceItem {
  deviceId: string;
  /** Such as "iPhone, Safari". */
  name: string;
  isThisOne: boolean;
  lastUsedOn: Day;
}

export interface AccountDetails {
  userId: string;
  name: string;
  email: string;
  frequency: EmailFrequency;
  /** The person stopped every email, or their mailbox refused one. */
  areEmailsStopped: boolean;
  alerts: AlertItem[];
  devices: DeviceItem[];
}

/** `closed` means that this server has no accounts, so the app must not offer one. */
export type AccountResponse =
  | { state: "closed" }
  | { state: "signed-out" }
  /** Without `canEmail` the alerts still work, and the page shows their news. */
  | { state: "signed-in"; canEmail: boolean; account: AccountDetails };

export interface AlertPreviewResponse {
  matchCount: number;
  /** There are more than an alert can follow. `matchCount` is then the most it can. */
  isTooWide: boolean;
}

/** The totals on the owner's page. */
export interface AccountTotals {
  people: number;
  alertsOn: number;
  emailsSentLastWeek: number;
  emailsStoppedLastWeek: number;
}
