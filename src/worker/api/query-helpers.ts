import type {
  AffordableHome,
  AffordableOpportunityItem,
  ApplicationPolicyItem,
  Bbox,
  LotteryShares,
  LowSeasonWindow,
} from "../../shared/types";
import { parseJsonStringArray } from "./http";

export const SPATIAL_BUCKET_SCALE = 100;

export const AMI_COLUMNS: Record<string, string> = {
  eli: "eli_units",
  vli: "vli_units",
  li: "li_units",
  mi: "mi_units",
  mid: "mid_units",
};

export const TRANSIT_MODES = new Set(["subway", "bus", "rail", "ferry", "citibike"]);
export const BUS_CLASSES = new Set(["local", "sbs", "express"]);

/** When a home opens, as how far from today. `soon` also holds the homes of `now`. */
const OPENING_WINDOWS: Record<string, string> = {
  now: "<= date('now')",
  soon: "<= date('now', '+1 month')",
  "1-3": "BETWEEN date('now', '+1 month', '+1 day') AND date('now', '+3 months')",
  "3-6": "BETWEEN date('now', '+3 months', '+1 day') AND date('now', '+6 months')",
};
export const OPENING_WINDOW_KEYS = new Set(Object.keys(OPENING_WINDOWS));

/** The SQL that keeps the listings of one window. A listing without any date passes none of them. */
export function openingClause(prefix: string, window: string): string {
  const col = (name: string) => (prefix ? `${prefix}.${name}` : name);
  const opensInWindow = `COALESCE(${col("available_date")}, ${col("move_out_date")}) ${OPENING_WINDOWS[window]}`;
  return window === "now" || window === "soon"
    ? `(${col("available_immediate")} = 1 OR ${opensInWindow})`
    : opensInWindow;
}

export function nullableString(value: unknown): string | null {
  return value == null ? null : String(value);
}

export function nullableNumber(value: unknown): number | null {
  return value == null ? null : Number(value);
}

export function slugifyManagerName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function normalizeCompareName(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .toUpperCase()
    .replaceAll("&", " AND ")
    .replaceAll(".", "")
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(
      /\b(LLC|INC|INCORPORATED|CORP|CORPORATION|LTD|LIMITED|CO|LP|LLP|MANAGEMENT|MGMT|PROPERTIES|REALTY)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function appendBboxClauses(prefix: string, bbox: Bbox | null, clauses: string[], binds: unknown[]): void {
  if (!bbox) return;
  const col = (name: string) => (prefix ? `${prefix}.${name}` : name);
  clauses.push(`${col("lat_bucket")} BETWEEN ? AND ? AND ${col("lon_bucket")} BETWEEN ? AND ?`);
  binds.push(
    Math.floor(bbox.south * SPATIAL_BUCKET_SCALE),
    Math.floor(bbox.north * SPATIAL_BUCKET_SCALE),
    Math.floor(bbox.west * SPATIAL_BUCKET_SCALE),
    Math.floor(bbox.east * SPATIAL_BUCKET_SCALE),
  );
  clauses.push(`${col("latitude")} BETWEEN ? AND ? AND ${col("longitude")} BETWEEN ? AND ?`);
  binds.push(bbox.south, bbox.north, bbox.west, bbox.east);
}

export function mapLowSeasonRow(row: Record<string, unknown>): LowSeasonWindow {
  return {
    borough: String(row.borough),
    startMonth: Number(row.low_season_start_month),
    endMonth: Number(row.low_season_end_month),
    months: parseJsonStringArray(nullableString(row.low_season_months_json)).map(Number),
    sampleYears: Number(row.sample_years),
  };
}

export function mapApplicationPolicyRow(row: Record<string, unknown>): ApplicationPolicyItem {
  const entityName = String(row.entity_name);
  return {
    slug: slugifyManagerName(entityName),
    entityName,
    directLeasing: Number(row.direct_leasing) === 1,
    leasingPhone: nullableString(row.leasing_phone),
    leasingEmail: nullableString(row.leasing_email),
    leasingUrl: nullableString(row.leasing_url),
    accessibilityUrl: nullableString(row.accessibility_url),
    incomeMultiple: nullableString(row.income_multiple),
    guarantorPolicy: nullableString(row.guarantor_policy),
    applicationFee: nullableString(row.application_fee),
    petPolicy: nullableString(row.pet_policy),
    requiredDocs: parseJsonStringArray(nullableString(row.required_docs_json)),
    sourceUrl: String(row.source_url),
    policySourceUrl: nullableString(row.policy_source_url),
  };
}

const BED_UNIT_COLUMNS = ["studio_units", "br1_units", "br2_units", "br3_units", "br4plus_units"];

/** The sizes a notice names, or else the sizes a lottery counts homes for. */
function readBedSizes(row: Record<string, unknown>): number[] {
  const named = (nullableString(row.bed_sizes) ?? "").split("|").filter(Boolean).map(Number);
  if (named.length > 0) return named;
  return BED_UNIT_COLUMNS.flatMap((column, beds) => (Number(row[column]) > 0 ? beds : []));
}

const NO_SHARES: LotteryShares = {
  mobility: null,
  visionHearing: null,
  communityBoard: null,
  cityWorkers: null,
  publicHousing: null,
  seniors: null,
};

export function mapAffordablePathwayRow(row: Record<string, unknown>): AffordableOpportunityItem {
  return {
    pathwayId: String(row.pathway_id),
    bbl: nullableString(row.bbl),
    pathwayKind: String(row.pathway_kind),
    projectName: nullableString(row.project_name),
    addressRaw: nullableString(row.address_raw),
    borough: nullableString(row.borough),
    zip: nullableString(row.zip),
    isMitchellLama: Number(row.is_mitchell_lama) === 1,
    isHousingConnectPql: Number(row.is_housing_connect_pql) === 1,
    nychdcRerental: Number(row.nychdc_rerental) === 1,
    isNycha: Number(row.is_nycha) === 1,
    nychaPrivatelyManaged: Number(row.nycha_privately_managed) === 1,
    extendedAffordability: Number(row.extended_affordability) === 1,
    amiUnits: {
      eli: nullableNumber(row.eli_units),
      vli: nullableNumber(row.vli_units),
      li: nullableNumber(row.li_units),
      mi: nullableNumber(row.mi_units),
      mid: nullableNumber(row.mid_units),
    },
    bedroomUnits: {
      studio: nullableNumber(row.studio_units),
      br1: nullableNumber(row.br1_units),
      br2: nullableNumber(row.br2_units),
      br3: nullableNumber(row.br3_units),
      br4plus: nullableNumber(row.br4plus_units),
    },
    totalAffordableUnits: nullableNumber(row.total_affordable_units),
    lotteryUrl: nullableString(row.lottery_url),
    lotteryStartDate: nullableString(row.lottery_start_date),
    lotteryEndDate: nullableString(row.lottery_end_date),
    communityBoard: nullableString(row.community_board),
    lotteryShares: row.lottery_shares_json ? (JSON.parse(String(row.lottery_shares_json)) as LotteryShares) : NO_SHARES,
    openNow: Number(row.open_now) === 1,
    waitingList: Number(row.waiting_list) === 1,
    incomeMin: nullableNumber(row.income_min),
    incomeMax: nullableNumber(row.income_max),
    rentMin: nullableNumber(row.rent_min),
    rentMax: nullableNumber(row.rent_max),
    homes: row.homes_json ? (JSON.parse(String(row.homes_json)) as AffordableHome[]) : [],
    bedSizes: readBedSizes(row),
    minAge: nullableNumber(row.min_age),
    adaptedFor: nullableString(row.adapted_for),
    latitude: nullableNumber(row.latitude ?? row.source_latitude),
    longitude: nullableNumber(row.longitude ?? row.source_longitude),
    reservedFor: nullableString(row.reserved_for),
    applyEmail: nullableString(row.apply_email),
    applyPhone: nullableString(row.apply_phone),
    noticeMonth: nullableString(row.notice_month),
    noticePdfUrl: nullableString(row.notice_pdf_url),
    sourceUrl: nullableString(row.source_url),
  };
}
