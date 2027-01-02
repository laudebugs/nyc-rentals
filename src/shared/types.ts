import type { AccountTotals } from "./account-types";
export interface Bbox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** The homes to rent in one building that pass every filter. */
export interface MatchingHomes {
  count: number;
  rentMin: number | null;
  rentMax: number | null;
}

export interface BuildingSearchItem {
  bbl: string;
  bin: string | null;
  borough: string;
  address: string | null;
  zipcode: string | null;
  latitude: number | null;
  longitude: number | null;
  bldgClass: string | null;
  buildingCategory: string;
  unitsRes: number;
  numFloors: number | null;
  yearBuilt: number | null;
  isCondo: boolean;
  rgbStabilized: boolean;
  ownerTier: string;
  agentTier: string;
  observedRentMin: number | null;
  observedRentMedian: number | null;
  observedRentMax: number | null;
  activeListingCount: number;
  forwardDatedCount: number;
  hasDirectContact: boolean;
  /** Holds affordable homes that the city paid towards. Nothing says that one is free. */
  isCityFinanced: boolean;
  /** Null when no filter is about the home itself, such as its size. */
  matchingHomes: MatchingHomes | null;
}

export interface BuildingClusterItem {
  clusterId: string;
  latitude: number;
  longitude: number;
  count: number;
  withListingsCount: number;
  withContactCount: number;
  minRent: number | null;
  maxRent: number | null;
}

/** Counts over every building that passes the filters, not only the page of them that is sent. */
export interface BuildingSearchSummary {
  rentStabilized: number;
  withListings: number;
  withContact: number;
  /** The year of the federal rent limits, when the voucher filter is on. */
  voucherFiscalYear: number | null;
}

export type BuildingSearchResponse =
  | {
      mode: "clusters";
      total: number;
      summary: BuildingSearchSummary;
      limit: number;
      offset: number;
      clusters: BuildingClusterItem[];
    }
  | {
      mode: "buildings";
      total: number;
      summary: BuildingSearchSummary;
      limit: number;
      offset: number;
      buildings: BuildingSearchItem[];
    };

export interface BuildingEntityItem {
  entityId: string;
  role: string;
  entityKind: string;
  displayName: string;
  entityClass: string | null;
  isMortgageServicer: boolean;
  buildingsCount: number;
  unitsCount: number;
  portfolioTier: string;
  businessPhone: string | null;
  businessEmail: string | null;
  website: string | null;
  contactPageUrl: string | null;
  applyUrl: string | null;
  businessAddress: string | null;
  businessZip: string | null;
  contactSourceUrl: string | null;
  contactSourceType: string;
  openViolationsPer100Units: number | null;
}

export interface BuildingRecordSummary {
  hpdRegistered: boolean;
  openViolationsTotal: number | null;
  openViolationsA: number | null;
  openViolationsB: number | null;
  openViolationsC: number | null;
  heatComplaints12m: number | null;
  bedbugInfestedUnits: number | null;
  bedbugFilingYear: number | null;
  violationsCheckedAt: string | null;
  complaintsCheckedAt: string | null;
  bedbugCheckedAt: string | null;
}

/** Housing court cases, renovation permits and evictions. */
export interface BuildingSignals {
  courtCases24m: number;
  courtCasesOpen: number;
  renovationJobs12m: number;
  evictions24m: number;
  checkedAt: string;
}

export interface BuildingListingItem {
  listingKey: string;
  platformId: string;
  listingUrl: string;
  unit: string | null;
  rent: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  listerName: string | null;
  listerContact: string | null;
  listerRole: string;
  /** As the lister writes it. The city may know the building by another street. */
  addressRaw: string | null;
  listerMatchesAgent: boolean;
  applyUrl: string | null;
  availableDate: string | null;
  availableImmediate: boolean;
  moveOutDate: string | null;
  feesAsStated: string | null;
  availabilityTier: string;
  status: string;
}

export interface RentBenchmarkItem {
  sourceKind: string;
  metricLabel: string;
  geoLevel: string;
  geoKey: string;
  fiscalYear: number | null;
  asOfPeriod: string | null;
  rentAll: number | null;
  rentStudio: number | null;
  rent1br: number | null;
  rent2br: number | null;
  rent3br: number | null;
  rent4br: number | null;
  yoyChangePct: number | null;
  sourceUrl: string | null;
  retrievedOn: string;
}

export interface RentTrendPoint {
  month: string;
  medianAskingRent: number | null;
  yoyChangePct: number | null;
}

export interface LowSeasonWindow {
  borough: string;
  startMonth: number;
  endMonth: number;
  months: number[];
  sampleYears: number;
}

interface LeasingPortalItem {
  portalUrl: string;
  portalType: string | null;
  firmName: string | null;
  matchConfidence: string | null;
}

export interface ApplicationPolicyItem {
  slug: string;
  entityName: string;
  directLeasing: boolean;
  leasingPhone: string | null;
  leasingEmail: string | null;
  leasingUrl: string | null;
  accessibilityUrl: string | null;
  incomeMultiple: string | null;
  guarantorPolicy: string | null;
  applicationFee: string | null;
  petPolicy: string | null;
  requiredDocs: string[];
  sourceUrl: string;
  policySourceUrl: string | null;
}

interface BuildingFreshnessItem {
  amenities: string[];
  lastDeedDate: string | null;
  hpdStaleFlag: boolean;
  newDeedFlag: boolean;
  dpsSubmetered: boolean | null;
  dpsDocUrl: string | null;
}

export interface NearestTransitItem {
  mode: string;
  stopId: string;
  stopName: string;
  lines: string[];
  distanceM: number;
  walkMinutes: number;
}

/** The yearly incomes that a home takes from households of one size, or of a span of sizes. */
export interface HouseholdLimit {
  sizeMin: number;
  sizeMax: number;
  incomeMin: number;
  incomeMax: number;
}

/** One kind of home in a re-rental notice. */
export interface AffordableHome {
  /** Bedroom counts, 0 for a studio. A waiting list often states one span for several sizes. */
  beds: number[];
  /** The highest income, as a share of the area median. */
  amiPercent: number | null;
  rentMin: number;
  rentMax: number;
  households: HouseholdLimit[];
}

/** The share of a lottery's homes, in percent, kept for a group or offered to it first. */
export interface LotteryShares {
  mobility: number | null;
  visionHearing: number | null;
  communityBoard: number | null;
  cityWorkers: number | null;
  publicHousing: number | null;
  seniors: number | null;
}

export interface AffordableOpportunityItem {
  pathwayId: string;
  bbl: string | null;
  pathwayKind: string;
  projectName: string | null;
  addressRaw: string | null;
  borough: string | null;
  zip: string | null;
  isMitchellLama: boolean;
  isHousingConnectPql: boolean;
  nychdcRerental: boolean;
  isNycha: boolean;
  nychaPrivatelyManaged: boolean;
  extendedAffordability: boolean;
  amiUnits: {
    eli: number | null;
    vli: number | null;
    li: number | null;
    mi: number | null;
    mid: number | null;
  };
  bedroomUnits: {
    studio: number | null;
    br1: number | null;
    br2: number | null;
    br3: number | null;
    br4plus: number | null;
  };
  totalAffordableUnits: number | null;
  lotteryUrl: string | null;
  lotteryStartDate: string | null;
  lotteryEndDate: string | null;
  /** Such as 208 for board 8 of the Bronx. */
  communityBoard: string | null;
  lotteryShares: LotteryShares;
  openNow: boolean;
  waitingList: boolean;
  incomeMin: number | null;
  incomeMax: number | null;
  rentMin: number | null;
  rentMax: number | null;
  /** Each kind of home with its limits. Empty for a lottery, and when the notice could not be read. */
  homes: AffordableHome[];
  /** Bedroom counts on offer, 0 for a studio. Empty when the source does not say. */
  bedSizes: number[];
  minAge: number | null;
  /** What some of the homes are adapted for. `reservedFor` holds it when every home is. */
  adaptedFor: string | null;
  /** From the matched building, or else from the city's list of lotteries. */
  latitude: number | null;
  longitude: number | null;
  reservedFor: string | null;
  applyEmail: string | null;
  applyPhone: string | null;
  noticeMonth: string | null;
  noticePdfUrl: string | null;
  sourceUrl: string | null;
}

export interface BuildingDetailResponse {
  building: Omit<BuildingSearchItem, "isCityFinanced" | "matchingHomes"> & {
    condoNo: string | null;
    ownerNameRaw: string | null;
    hpdBuildingId: string | null;
    hpdRegistrationId: string | null;
    hpdLastRegistrationDate: string | null;
    hpdRegistrationEndDate: string | null;
    isMortgageServicer: boolean;
  };
  observedRent: {
    min: number | null;
    median: number | null;
    max: number | null;
    listingCount: number;
  } | null;
  record: BuildingRecordSummary | null;
  /** Null until the city's lists were read for the first time. */
  signals: BuildingSignals | null;
  entities: BuildingEntityItem[];
  leasingPortals: LeasingPortalItem[];
  applicationPolicy: ApplicationPolicyItem | null;
  affordablePathways: AffordableOpportunityItem[];
  freshness: BuildingFreshnessItem | null;
  listings: BuildingListingItem[];
  nearestTransit: NearestTransitItem[];
  benchmarks: {
    acsRentPaid: RentBenchmarkItem | null;
    streetEasyAsking: RentBenchmarkItem | null;
    hudZipSafmr: RentBenchmarkItem | null;
  };
  rentHistory: RentTrendPoint[];
  lowSeason: LowSeasonWindow | null;
}

export interface ManagerSummary extends ApplicationPolicyItem {
  /** Buildings with a leasing page of their own. */
  portalCount: number;
  /** Buildings that city records name the firm for, or that have a leasing page of its own. */
  buildingsCount: number;
  /** The same buildings by borough, without the boroughs that have none. */
  boroughs: BoroughHoldings[];
}

export interface BoroughHoldings {
  borough: string;
  buildings: number;
  homes: number;
}

export interface ManagerDetailResponse {
  manager: ApplicationPolicyItem;
  /** All their buildings. `buildings` holds the 500 largest. */
  total: number;
  buildings: Array<{
    bbl: string;
    borough: string;
    address: string | null;
    latitude: number | null;
    longitude: number | null;
    unitsRes: number;
    portalUrl: string | null;
  }>;
}

export interface AreaListingItem {
  listingKey: string;
  platformId: string;
  listingUrl: string;
  addressRaw: string | null;
  borough: string | null;
  zip: string | null;
  rent: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  listerName: string | null;
  listerRole: string;
  applyUrl: string | null;
  availableDate: string | null;
  availableImmediate: boolean;
  moveOutDate: string | null;
  feesAsStated: string | null;
  status: string;
}

export interface AreaListingsResponse {
  total: number;
  limit: number;
  offset: number;
  listings: AreaListingItem[];
}

export interface AffordableResponse {
  total: number;
  limit: number;
  offset: number;
  opportunities: AffordableOpportunityItem[];
}

export interface TransitStopItem {
  stopId: string;
  mode: string;
  name: string;
  agency: string | null;
  serviceClass: string | null;
  capacity: number | null;
  lines: string[];
  color: string | null;
  latitude: number;
  longitude: number;
}

export interface TransitResponse {
  total: number;
  stops: TransitStopItem[];
}

export interface MetaResponse {
  sources: Array<{
    sourceId: string;
    name: string;
    sourceUrl: string | null;
    recordCount: number;
    retrievedOn: string;
  }>;
  boroughRentTrends: Array<{
    borough: string;
    month: string;
    medianAskingRent: number | null;
    yoyChangePct: number | null;
  }>;
  neighborhoodRentTrends: Array<{
    areaName: string;
    borough: string | null;
    month: string;
    medianAskingRent: number | null;
    yoyChangePct: number | null;
  }>;
  lowSeasons: LowSeasonWindow[];
}

interface PointOnMap {
  latitude: number;
  longitude: number;
}

/** One thing that typed words may mean. */
export type Suggestion =
  | ({
      kind: "building";
      bbl: string;
      address: string;
      borough: string;
      zipcode: string | null;
      homes: number;
      homesToRent: number;
    } & PointOnMap)
  | ({ kind: "project"; name: string; bbl: string; address: string; borough: string } & PointOnMap)
  /** A place in the city that holds none of our apartment buildings. */
  | ({ kind: "address"; address: string; borough: string | null; zipcode: string | null } & PointOnMap)
  | ({ kind: "station"; stopId: string; name: string; lines: string[] } & PointOnMap)
  | { kind: "manager"; slug: string; name: string }
  | { kind: "zip"; zipcode: string; borough: string; buildings: number }
  | { kind: "borough"; borough: string };

export interface SuggestResponse {
  suggestions: Suggestion[];
}

export type IngestionCadence = "daily" | "weekly" | "monthly" | "manual";
export type IngestionRunStatus = "running" | "succeeded" | "failed" | "dry_run";

export interface IngestionPipelineItem {
  pipelineId: string;
  name: string;
  description: string;
  cadence: IngestionCadence;
  cadenceHours: number;
  enabled: boolean;
  sourceUrl: string;
  lastRunId: string | null;
  lastStatus: IngestionRunStatus | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  nextDueAt: string | null;
}

export interface IngestionRunItem {
  runId: string;
  pipelineId: string;
  trigger: "cron" | "manual";
  dryRun: boolean;
  status: IngestionRunStatus;
  triggeredBy: string | null;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  recordsFetched: number;
  recordsUpserted: number;
  recordsSkipped: number;
  errorMessage: string | null;
  meta: Record<string, unknown> | null;
}

export interface AdminOverviewResponse {
  /** Null on a server without accounts. */
  accounts: AccountTotals | null;
  operator: {
    email: string;
    authMode: "cloudflare-access" | "local-dev";
  };
  summary: {
    totalPipelines: number;
    enabledPipelines: number;
    failingPipelines: number;
    neverRunPipelines: number;
    totalSourceRecords: number;
  };
  pipelines: IngestionPipelineItem[];
  recentRuns: IngestionRunItem[];
  sources: MetaResponse["sources"];
}
