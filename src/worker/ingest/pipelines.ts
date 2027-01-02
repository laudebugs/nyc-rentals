import type { AffordableHome } from "../../shared/types";
import { SPATIAL_BUCKET_SCALE } from "../api/query-helpers";
import { runBuildingSignals } from "./building-signals";
import { runHousingAnywhereNyc } from "./housinganywhere";
import { runHpdBuildingRecord } from "./hpd-building-record";
import { runHpdOfficialLists } from "./hpd-official-lists";
import { fetchLotteryBuildings, type LotteryBuilding, readCommunityBoard, readLotteryShares } from "./lottery-details";
import { hasOtherIncomeLimits } from "./notice-homes";
import { type Notice, type NoticeOpening, readNotice } from "./nychdc-notice";
import { runAvalonBay, runRelatedRentals, runRockrose, runStonehengeNyc, runUdr } from "./operators";
import {
  BOROUGH_BY_CODE,
  buildSocrataUrl,
  dateInNewYork,
  fetchJson,
  makeBbl,
  type PipelineHandler,
  runStatementChunks,
  type StandaloneFetch,
  soqlText,
  stableId,
  toFiniteNumber,
} from "./pipeline-helpers";
import { summarizeHomes } from "./rerental-facts";
import { runTelegramRerentalAlert } from "./telegram";
import { runTelegramAptForRentNy, runTelegramBrokerIrina } from "./telegram-brokers";

const NYCHDC_RERENTALS_URL = "https://www.nychdc.com/find-re-rentals";
const NYCHDC_RERENTALS_API_URL = "https://www.nychdc.com/api/re-rentals";
const HOUSING_CONNECT_URL = "https://data.cityofnewyork.us/resource/vy5i-a666.json";
const CITIBIKE_GBFS_URL = "https://gbfs.citibikenyc.com/gbfs/en/station_information.json";
const ACRIS_MASTER_BASE = "https://data.cityofnewyork.us/resource/bnx9-e6tj.json";
const ACRIS_LEGALS_BASE = "https://data.cityofnewyork.us/resource/8h5j-fqxa.json";

const WORKER_BATCH_LIMIT = 250;
/** 2 lotteries were open on 2026-12-31. A full page means that some may be missing, and those would be closed. */
const OPEN_LOTTERY_LIMIT = 1_000;

/** The second request names each deed in its URL. 400 deeds gave 10,140 characters, which the city accepted. */
const DEEDS_PER_REQUEST = 400;
/** The city adds about a month of deeds at a time, up to 5,700. A run reads 4,800, and the next one reads the rest. */
const MAX_DEED_REQUESTS_PER_RUN = 12;
/** The city publishes one extract a month, so 60 days reach back past the last deeds that the importer loaded. */
const FIRST_DEED_RUN_DAYS = 60;
/** An extract also has corrections of deeds from as far back as 1966. The importer calls a deed new for 18 months too. */
const NEW_DEED_WINDOW_MONTHS = 18;
/** On 2026-12-31, 400 deeds had 419 lots. A full page means that some lots may be missing. */
const DEED_LOT_LIMIT = 5_000;

const BOROUGH_ALIASES: Record<string, string> = {
  manhattan: "Manhattan",
  mn: "Manhattan",
  "new york": "Manhattan",
  bronx: "Bronx",
  bx: "Bronx",
  "the bronx": "Bronx",
  brooklyn: "Brooklyn",
  bk: "Brooklyn",
  kings: "Brooklyn",
  queens: "Queens",
  qn: "Queens",
  "staten island": "Staten Island",
  si: "Staten Island",
  richmond: "Staten Island",
};

function normalizeBorough(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  return BOROUGH_ALIASES[cleaned] ?? BOROUGH_BY_CODE[cleaned] ?? null;
}

function toNonEmptyString(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractZip(text: string | null): string | null {
  if (!text) return null;
  // Matches 5-digit NYC ZIP codes (10000-11999, e.g., 10036, 11212).
  const match = text.match(/\b(1[01]\d{3})\b/);
  return match?.[1] ?? null;
}

function resolveSafeUrl(raw: unknown, base: string): string | null {
  const value = toNonEmptyString(raw);
  if (!value) return null;
  try {
    return new URL(value, base).toString();
  } catch {
    return null;
  }
}

interface RerentalPage {
  json?: Array<Record<string, unknown>>;
  pagination?: { "page-count"?: number; "total-results"?: number };
}

/** Reads the list that https://www.nychdc.com/find-re-rentals shows. `recipes/nychdc-rerentals/` describes it. */
async function fetchRerentals(fetchImpl: StandaloneFetch): Promise<Array<Record<string, unknown>>> {
  const rerentals: Array<Record<string, unknown>> = [];
  let pageCount = 1;
  let publishedTotal = 0;
  for (let page = 1; page <= pageCount; page += 1) {
    const url = `${NYCHDC_RERENTALS_API_URL}?current-page=${page}`;
    const payload = await fetchJson<RerentalPage | null>(fetchImpl, url);
    const items = payload && typeof payload === "object" ? payload.json : undefined;
    const pagination = payload && typeof payload === "object" ? payload.pagination : undefined;
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error(`No re-rentals on page ${page} of ${pageCount} from ${url}`);
    }
    if (typeof pagination?.["page-count"] !== "number") throw new Error(`No page count from ${url}`);
    if (typeof pagination["total-results"] !== "number") throw new Error(`No total from ${url}`);
    rerentals.push(
      ...items.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object")),
    );
    pageCount = pagination["page-count"];
    publishedTotal = pagination["total-results"];
  }
  // The caller closes every home that is not on this list, so a gap must not pass. When the list changes between two
  // requests, one home can come twice while another is missing. So this counts the IDs, not the items.
  const distinctIds = new Set(rerentals.map((rerental) => rerental.nid)).size;
  if (distinctIds !== publishedTotal) {
    throw new Error(`Read ${distinctIds} different re-rentals, but NYCHDC says that there are ${publishedTotal}`);
  }
  return rerentals;
}

interface StoredRerental {
  pathway_id: string;
  homes_json: string | null;
  notice_pdf_url: string | null;
  open_now: number;
  waiting_list: number;
}

/** What the row already says, if that still holds. Null when the row is new, has another notice, or was closed. */
function reusableOpening(stored: StoredRerental | undefined, pdfUrl: string | null): NoticeOpening | null {
  if (!stored || stored.notice_pdf_url !== pdfUrl) return null;
  const opening = { openNow: stored.open_now === 1, waitingList: stored.waiting_list === 1 };
  return opening.openNow || opening.waitingList ? opening : null;
}

const runNychdcRerentals: PipelineHandler = async (ctx) => {
  const rerentals = await fetchRerentals(ctx.fetchImpl);
  const retrievedOn = ctx.nowIso.slice(0, 10);

  const { results: storedRerentals } = await ctx.db
    .prepare(
      `SELECT pathway_id, homes_json, notice_pdf_url, open_now, waiting_list FROM affordable_pathways
       WHERE pathway_kind = 'nychdc-rerental'`,
    )
    .all<StoredRerental>();
  const storedById = new Map(storedRerentals.map((stored) => [stored.pathway_id, stored]));

  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;
  const listedPathwayIds = new Set<string>();
  const unreadNotices: string[] = [];
  const noticesWithoutHomes: string[] = [];
  const noticesWithOtherLimits: string[] = [];

  for (const raw of rerentals) {
    const nid = toNonEmptyString(String(raw.nid ?? ""));
    if (!nid) throw new Error(`NYCHDC sent a re-rental without an ID: ${JSON.stringify(raw).slice(0, 200)}`);
    // The key is the importer's `listingKey`.
    const pathwayId = stableId("hdc", `nychdc-rerentals:${nid}`);
    listedPathwayIds.add(pathwayId);

    const title = toNonEmptyString(raw.title) ?? `NYCHDC Property ${nid}`;
    const address = toNonEmptyString(raw.address);
    const borough = normalizeBorough(raw.borough);
    const zip = extractZip(address);
    const pdfUrl = resolveSafeUrl(raw.pdf, "https://www.nychdc.com");
    const ctaUrl = resolveSafeUrl(raw.cta, "https://www.nychdc.com");

    const stored = storedById.get(pathwayId);
    const storedOpening = reusableOpening(stored, pdfUrl);
    let notice: Notice;
    try {
      notice =
        storedOpening && stored?.homes_json
          ? { opening: storedOpening, homes: JSON.parse(stored.homes_json) as AffordableHome[] }
          : await readNotice(ctx.fetchImpl, pdfUrl);
    } catch (error) {
      if (storedOpening) {
        // The same notice was read before, without its homes. What is open still holds, and the next run tries again.
        notice = { opening: storedOpening, homes: null };
      } else {
        // The stored row, if any, stays as it is, so the next run tries this notice again.
        unreadNotices.push(`${title} (${error instanceof Error ? error.message : String(error)})`);
        recordsSkipped += 1;
        continue;
      }
    }

    const { opening, homes } = notice;
    if (!homes) noticesWithoutHomes.push(title);
    else if (hasOtherIncomeLimits(homes)) noticesWithOtherLimits.push(title);
    const facts = summarizeHomes(homes, raw);

    recordsUpserted += 1;
    if (ctx.dryRun) continue;

    // Facts that a person or an earlier run read stay only while the notice is the same one.
    // An update leaves the name and a link to the manager's own site alone, because the importer took them from the
    // notice. A stored link that equals the notice or the source page is only a fallback, so that one is replaced.
    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO affordable_pathways (
             pathway_id, bbl, pathway_kind, project_name, address_raw, borough, zip,
             nychdc_rerental, open_now, waiting_list, lottery_url, notice_pdf_url, source_url, retrieved_on,
             homes_json, rent_min, rent_max, income_min, income_max, bed_sizes, min_age, adapted_for
           ) VALUES (?, NULL, 'nychdc-rerental', ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(pathway_id) DO UPDATE SET
             address_raw = excluded.address_raw,
             borough = excluded.borough,
             zip = excluded.zip,
             lottery_url = CASE
               WHEN COALESCE(affordable_pathways.lottery_url, affordable_pathways.source_url)
                 IN (affordable_pathways.notice_pdf_url, affordable_pathways.source_url) THEN excluded.lottery_url
               ELSE affordable_pathways.lottery_url
             END,
             open_now = excluded.open_now,
             waiting_list = excluded.waiting_list,
             notice_pdf_url = excluded.notice_pdf_url,
             retrieved_on = excluded.retrieved_on,
             homes_json = excluded.homes_json,
             rent_min = CASE WHEN affordable_pathways.notice_pdf_url IS excluded.notice_pdf_url
               THEN COALESCE(excluded.rent_min, affordable_pathways.rent_min) ELSE excluded.rent_min END,
             rent_max = CASE WHEN affordable_pathways.notice_pdf_url IS excluded.notice_pdf_url
               THEN COALESCE(excluded.rent_max, affordable_pathways.rent_max) ELSE excluded.rent_max END,
             income_min = CASE WHEN affordable_pathways.notice_pdf_url IS excluded.notice_pdf_url
               THEN COALESCE(excluded.income_min, affordable_pathways.income_min) ELSE excluded.income_min END,
             income_max = CASE WHEN affordable_pathways.notice_pdf_url IS excluded.notice_pdf_url
               THEN COALESCE(excluded.income_max, affordable_pathways.income_max) ELSE excluded.income_max END,
             bed_sizes = CASE WHEN affordable_pathways.notice_pdf_url IS excluded.notice_pdf_url
               THEN COALESCE(excluded.bed_sizes, affordable_pathways.bed_sizes) ELSE excluded.bed_sizes END,
             min_age = CASE WHEN affordable_pathways.notice_pdf_url IS excluded.notice_pdf_url
               THEN COALESCE(affordable_pathways.min_age, excluded.min_age) ELSE excluded.min_age END,
             adapted_for = CASE WHEN affordable_pathways.notice_pdf_url IS excluded.notice_pdf_url
               THEN COALESCE(affordable_pathways.adapted_for, excluded.adapted_for) ELSE excluded.adapted_for END`,
        )
        .bind(
          pathwayId,
          title,
          address,
          borough,
          zip,
          opening.openNow ? 1 : 0,
          opening.waitingList ? 1 : 0,
          ctaUrl ?? pdfUrl ?? NYCHDC_RERENTALS_URL,
          pdfUrl,
          NYCHDC_RERENTALS_URL,
          retrievedOn,
          homes && JSON.stringify(homes),
          facts.rentMin,
          facts.rentMax,
          facts.incomeMin,
          facts.incomeMax,
          facts.bedSizes,
          facts.minAge,
          facts.adaptedFor,
        ),
    );
  }

  if (!ctx.dryRun) {
    // The list is complete, so NYCHDC no longer offers any other home, nor a place on its waiting list.
    statements.push(
      ctx.db
        .prepare(
          `UPDATE affordable_pathways SET open_now = 0, waiting_list = 0
           WHERE pathway_kind = 'nychdc-rerental' AND (open_now = 1 OR waiting_list = 1)
             AND pathway_id NOT IN (SELECT value FROM json_each(?))`,
        )
        .bind(JSON.stringify([...listedPathwayIds])),
    );
    await runStatementChunks(ctx.db, statements);
  }

  return {
    recordsFetched: rerentals.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { lastCount: listedPathwayIds.size },
    summary:
      `NYCHDC lists ${listedPathwayIds.size} re-rentals.` +
      (unreadNotices.length > 0
        ? ` Could not tell what ${unreadNotices.length} offer: ${unreadNotices.join("; ")}.`
        : "") +
      (noticesWithoutHomes.length > 0 ? ` Found no list of homes in: ${noticesWithoutHomes.join("; ")}.` : "") +
      (noticesWithOtherLimits.length > 0
        ? ` Update src/shared/income-limits.ts, which disagrees with: ${noticesWithOtherLimits.join("; ")}.`
        : ""),
    sourceTable: "affordable_pathways",
    sourceTitle: "NYCHDC Find Re-Rentals",
    sourceUrl: NYCHDC_RERENTALS_URL,
  };
};

/** An empty list is true between two rounds of lotteries. It is an error while a lottery that we know still runs. */
async function assertNoStoredLotteryIsOpen(db: D1Database, today: string): Promise<void> {
  const stored = await db
    .prepare(
      `SELECT pathway_id FROM affordable_pathways
       WHERE pathway_kind = 'open-lottery' AND open_now = 1 AND lottery_end_date >= ?`,
    )
    .bind(today)
    .first<{ pathway_id: string }>();
  if (stored) throw new Error(`Housing Connect returned no open lottery, but ${stored.pathway_id} has not ended`);
}

const runHousingConnectLotteries: PipelineHandler = async (ctx) => {
  const today = dateInNewYork(ctx.nowIso);
  const openLotteriesUrl = buildSocrataUrl(HOUSING_CONNECT_URL, {
    $where: `lottery_end_date >= ${soqlText(today)}`,
    $order: "lottery_id",
    $limit: String(OPEN_LOTTERY_LIMIT),
  });
  const rows = await fetchJson<Array<Record<string, unknown>>>(ctx.fetchImpl, openLotteriesUrl);
  if (rows.length >= OPEN_LOTTERY_LIMIT) {
    throw new Error(`Housing Connect returned ${rows.length} open lotteries, so some may be missing`);
  }
  if (rows.length === 0) await assertNoStoredLotteryIsOpen(ctx.db, today);
  let buildingByLottery = new Map<string, LotteryBuilding>();
  let addressProblem = "";
  try {
    buildingByLottery = await fetchLotteryBuildings(
      ctx.fetchImpl,
      rows.flatMap((row) => toNonEmptyString(row.lottery_id) ?? []),
    );
  } catch (error) {
    // The dates and homes matter more than the addresses, which the next run can still add.
    addressProblem = ` Could not read their addresses: ${error instanceof Error ? error.message : String(error)}`;
  }
  const openPathwayIds: string[] = [];
  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;

  for (const row of rows) {
    const lotteryId = toNonEmptyString(row.lottery_id);
    if (!lotteryId) {
      recordsSkipped += 1;
      continue;
    }

    const projectName = toNonEmptyString(row.lottery_name) ?? `Housing Connect #${lotteryId}`;
    // A community board such as "208" starts with the borough's code.
    const borough = normalizeBorough(row.borough) ?? normalizeBorough(String(row.community_board ?? "").charAt(0));
    // The city sends "Multiple" for some lotteries with several buildings.
    const zip = extractZip(toNonEmptyString(row.postcode));
    const totalUnits = toFiniteNumber(row.unit_count);
    const endDate = toNonEmptyString(row.lottery_end_date)?.slice(0, 10) ?? null;
    const pathwayId = `hc:${lotteryId}`;

    openPathwayIds.push(pathwayId);
    recordsUpserted += 1;
    if (ctx.dryRun) continue;

    const building = buildingByLottery.get(lotteryId);
    // The city can publish the address later than the lottery, so without one an update keeps what the row already has.
    // A missing unit count stays NULL, because 0 would claim that there are none.
    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO affordable_pathways (
             pathway_id, pathway_kind, project_name, borough, zip,
             eli_units, vli_units, li_units, mi_units, mid_units,
             studio_units, br1_units, br2_units, br3_units, br4plus_units, total_affordable_units,
             lottery_url, lottery_end_date, open_now, waiting_list, source_url, retrieved_on,
             bbl, address_raw, lottery_start_date, community_board, lottery_shares_json,
             source_latitude, source_longitude
           ) VALUES (?, 'open-lottery', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(pathway_id) DO UPDATE SET
             project_name = excluded.project_name,
             borough = excluded.borough,
             zip = excluded.zip,
             eli_units = excluded.eli_units,
             vli_units = excluded.vli_units,
             li_units = excluded.li_units,
             mi_units = excluded.mi_units,
             mid_units = excluded.mid_units,
             studio_units = excluded.studio_units,
             br1_units = excluded.br1_units,
             br2_units = excluded.br2_units,
             br3_units = excluded.br3_units,
             br4plus_units = excluded.br4plus_units,
             total_affordable_units = excluded.total_affordable_units,
             lottery_url = excluded.lottery_url,
             lottery_end_date = excluded.lottery_end_date,
             open_now = excluded.open_now,
             retrieved_on = excluded.retrieved_on,
             bbl = CASE WHEN ? THEN excluded.bbl ELSE affordable_pathways.bbl END,
             address_raw = CASE WHEN ? THEN excluded.address_raw ELSE affordable_pathways.address_raw END,
             lottery_start_date = excluded.lottery_start_date,
             community_board = excluded.community_board,
             lottery_shares_json = excluded.lottery_shares_json,
             source_latitude = excluded.source_latitude,
             source_longitude = excluded.source_longitude`,
        )
        .bind(
          pathwayId,
          projectName,
          borough,
          zip,
          toFiniteNumber(row.applied_income_ami_ext_low),
          toFiniteNumber(row.applied_income_ami_very_low),
          toFiniteNumber(row.applied_income_ami_low),
          toFiniteNumber(row.applied_income_ami_moderate),
          toFiniteNumber(row.applied_income_ami_middle),
          toFiniteNumber(row.unit_distribution_studio),
          toFiniteNumber(row.unit_distribution_1bed),
          toFiniteNumber(row.unit_distribution_2bed),
          toFiniteNumber(row.unit_distribution_3bed),
          toFiniteNumber(row.unit_distribution_4bed),
          totalUnits,
          `https://housingconnect.nyc.gov/PublicWeb/details/${lotteryId}`,
          endDate,
          HOUSING_CONNECT_URL,
          today,
          building?.bbl ?? null,
          building?.address ?? null,
          toNonEmptyString(row.lottery_start_date)?.slice(0, 10) ?? null,
          readCommunityBoard(row.community_board),
          JSON.stringify(readLotteryShares(row)),
          toFiniteNumber(row.latitude),
          toFiniteNumber(row.longitude),
          building ? 1 : 0,
          building ? 1 : 0,
        ),
    );
  }

  if (!ctx.dryRun) {
    // The city's list is complete, so any other lottery has ended. This also closes rows that have an older ID.
    statements.push(
      ctx.db
        .prepare(
          `UPDATE affordable_pathways SET open_now = 0
           WHERE pathway_kind = 'open-lottery' AND open_now = 1
             AND pathway_id NOT IN (SELECT value FROM json_each(?))`,
        )
        .bind(JSON.stringify(openPathwayIds)),
    );
    await runStatementChunks(ctx.db, statements);
  }

  return {
    recordsFetched: rows.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { lastSyncedOn: today },
    summary: `${recordsUpserted} NYC Housing Connect lotteries are open.${addressProblem}`,
    sourceTable: "affordable_pathways",
    sourceTitle: "NYC Housing Connect Lotteries (Socrata vy5i-a666)",
    sourceUrl: HOUSING_CONNECT_URL,
  };
};

const runCitibikeStations: PipelineHandler = async (ctx) => {
  const payload = await fetchJson<{ data?: { stations?: Array<Record<string, unknown>> } }>(
    ctx.fetchImpl,
    CITIBIKE_GBFS_URL,
  );
  const allStations = payload.data?.stations ?? [];
  const startOffset =
    typeof ctx.cursor?.offset === "number" && Number.isInteger(ctx.cursor.offset) && ctx.cursor.offset >= 0
      ? ctx.cursor.offset
      : 0;
  const effectiveOffset = startOffset >= allStations.length ? 0 : startOffset;
  const batch = allStations.slice(effectiveOffset, effectiveOffset + WORKER_BATCH_LIMIT);
  const retrievedOn = ctx.nowIso.slice(0, 10);

  const statements: D1PreparedStatement[] = [];
  let recordsUpserted = 0;
  let recordsSkipped = 0;

  for (const station of batch) {
    const stationId = toNonEmptyString(station.station_id);
    const name = toNonEmptyString(station.name);
    const lat = toFiniteNumber(station.lat);
    const lon = toFiniteNumber(station.lon);
    if (!stationId || !name || lat === null || lon === null) {
      recordsSkipped += 1;
      continue;
    }

    const capacity = toFiniteNumber(station.capacity);
    recordsUpserted += 1;
    if (ctx.dryRun) continue;

    statements.push(
      ctx.db
        .prepare(
          `INSERT INTO transit_stops (
             stop_id, mode, name, agency, capacity, lines_json, lines_search,
             latitude, longitude, lat_bucket, lon_bucket, retrieved_on
           ) VALUES (?, 'citibike', ?, 'Citi Bike', ?, '["Citi Bike"]', '|CITI BIKE|', ?, ?, ?, ?, ?)
           ON CONFLICT(stop_id) DO UPDATE SET
             name = excluded.name,
             capacity = excluded.capacity,
             latitude = excluded.latitude,
             longitude = excluded.longitude,
             lat_bucket = excluded.lat_bucket,
             lon_bucket = excluded.lon_bucket,
             retrieved_on = excluded.retrieved_on`,
        )
        .bind(
          `citibike:${stationId}`,
          name,
          capacity,
          lat,
          lon,
          Math.floor(lat * SPATIAL_BUCKET_SCALE),
          Math.floor(lon * SPATIAL_BUCKET_SCALE),
          retrievedOn,
        ),
    );
  }

  if (!ctx.dryRun && statements.length > 0) {
    await runStatementChunks(ctx.db, statements);
  }

  // Wrap cursor back to 0 once the final slice of the GBFS station list is reached.
  const nextOffset = effectiveOffset + batch.length >= allStations.length ? 0 : effectiveOffset + batch.length;

  return {
    recordsFetched: batch.length,
    recordsUpserted,
    recordsSkipped,
    nextCursor: { offset: nextOffset, totalStations: allStations.length },
    summary: `Synced ${recordsUpserted} Citi Bike GBFS stations (offset ${effectiveOffset}/${allStations.length}).`,
    sourceTable: "transit_stops",
    sourceTitle: "Citi Bike GBFS Station Information",
    sourceUrl: CITIBIKE_GBFS_URL,
  };
};

/** The last deed that was read. The next request starts right after it. */
interface DeedPosition {
  /**
   * The city's `good_through_date`: the last day of the monthly extract that the deed came in. The recorded date would
   * not do, because an extract also has deeds that were recorded in earlier months.
   */
  extractDate: string;
  /** Tells the deeds of one extract apart. Empty before the first one. */
  documentId: string;
}

interface DeedRow {
  document_id: string;
  recorded_datetime: string;
  good_through_date: string;
}

interface DeedLotRow {
  document_id?: string;
  borough?: string;
  block?: string;
  lot?: string;
}

function readDeedPosition(cursor: Record<string, unknown> | null, nowIso: string): DeedPosition {
  const { extractDate, documentId } = cursor ?? {};
  if (typeof extractDate === "string" && typeof documentId === "string") return { extractDate, documentId };
  // An older version saved another kind of cursor, and it skipped deeds. So that one does not count.
  const firstDay = new Date(Date.parse(nowIso) - FIRST_DEED_RUN_DAYS * 24 * 60 * 60 * 1000);
  return { extractDate: firstDay.toISOString().slice(0, 10), documentId: "" };
}

function fetchDeedsAfter(fetchImpl: typeof fetch, position: DeedPosition, nowIso: string): Promise<DeedRow[]> {
  const oldestNewDeed = new Date(nowIso);
  oldestNewDeed.setUTCMonth(oldestNewDeed.getUTCMonth() - NEW_DEED_WINDOW_MONTHS);
  const extractDate = soqlText(position.extractDate);
  const url = buildSocrataUrl(ACRIS_MASTER_BASE, {
    $select: "document_id,recorded_datetime,good_through_date",
    $where:
      `doc_type='DEED' AND recorded_datetime >= ${soqlText(oldestNewDeed.toISOString().slice(0, 10))}` +
      ` AND (good_through_date > ${extractDate}` +
      ` OR (good_through_date = ${extractDate} AND document_id > ${soqlText(position.documentId)}))`,
    $order: "good_through_date,document_id",
    $limit: String(DEEDS_PER_REQUEST),
  });
  return fetchJson<DeedRow[]>(fetchImpl, url);
}

async function fetchDeedLots(fetchImpl: typeof fetch, deeds: DeedRow[]): Promise<DeedLotRow[]> {
  const url = buildSocrataUrl(ACRIS_LEGALS_BASE, {
    $select: "document_id,borough,block,lot",
    $where: `document_id in(${deeds.map((deed) => soqlText(deed.document_id)).join(",")})`,
    $limit: String(DEED_LOT_LIMIT),
  });
  const lots = await fetchJson<DeedLotRow[]>(fetchImpl, url);
  if (lots.length >= DEED_LOT_LIMIT) {
    throw new Error(`ACRIS returned ${lots.length} lots for ${deeds.length} deeds, so some may be missing`);
  }
  return lots;
}

/**
 * Returns how many rows it wrote. A building with several deeds can count more than once. A lot without a building in our tables is left out, as in the importer,
 * and so is a deed older than the stored one. It is one statement for all lots, because D1 limits the statements of a run.
 */
async function saveDeeds(
  db: D1Database,
  lotDeeds: Array<{ bbl: string; recordedOn: string; documentId: string }>,
  retrievedOn: string,
): Promise<number> {
  const result = await db
    .prepare(
      `INSERT INTO building_attributes_and_freshness (
         bbl, last_deed_date, deed_document_id, new_deed_flag, source_url, retrieved_on
       )
       SELECT buildings.bbl, deed.value ->> 'recordedOn', deed.value ->> 'documentId', 1, ?, ?
       FROM json_each(?) AS deed
       JOIN buildings ON buildings.bbl = deed.value ->> 'bbl'
       WHERE true -- SQLite needs a WHERE between a SELECT and ON CONFLICT.
       ON CONFLICT(bbl) DO UPDATE SET
         last_deed_date = excluded.last_deed_date,
         deed_document_id = excluded.deed_document_id,
         new_deed_flag = 1,
         retrieved_on = excluded.retrieved_on
       WHERE building_attributes_and_freshness.last_deed_date IS NULL
         OR excluded.last_deed_date >= building_attributes_and_freshness.last_deed_date`,
    )
    .bind(ACRIS_MASTER_BASE, retrievedOn, JSON.stringify(lotDeeds))
    .run();
  return result.meta.changes;
}

const runAcrisRecentDeeds: PipelineHandler = async (ctx) => {
  const retrievedOn = ctx.nowIso.slice(0, 10);
  let position = readDeedPosition(ctx.cursor, ctx.nowIso);
  let deedsRead = 0;
  let recordsFetched = 0;
  let recordsUpserted = 0;
  let reachedLastDeed = false;

  for (let request = 0; request < MAX_DEED_REQUESTS_PER_RUN && !reachedLastDeed; request += 1) {
    const deeds = await fetchDeedsAfter(ctx.fetchImpl, position, ctx.nowIso);
    reachedLastDeed = deeds.length < DEEDS_PER_REQUEST;
    const lastDeed = deeds.at(-1);
    // The request for the lots would fail on an empty list.
    if (!lastDeed) break;

    const recordedOnByDocument = new Map(deeds.map((deed) => [deed.document_id, deed.recorded_datetime.slice(0, 10)]));
    const lots = await fetchDeedLots(ctx.fetchImpl, deeds);
    const lotDeeds = lots.flatMap(({ document_id: documentId = "", borough, block, lot }) => {
      const bbl = makeBbl(borough, block, lot);
      const recordedOn = recordedOnByDocument.get(documentId);
      return bbl && recordedOn ? [{ bbl, recordedOn, documentId }] : [];
    });
    // A dry run does not look for the building or the stored deed, so it counts every lot.
    recordsUpserted += ctx.dryRun ? lotDeeds.length : await saveDeeds(ctx.db, lotDeeds, retrievedOn);

    position = { extractDate: lastDeed.good_through_date, documentId: lastDeed.document_id };
    deedsRead += deeds.length;
    recordsFetched += lots.length;
  }

  return {
    recordsFetched,
    recordsUpserted,
    recordsSkipped: recordsFetched - recordsUpserted,
    // The copy gives the interface the index signature that a cursor needs.
    nextCursor: { ...position },
    summary:
      `Read ${deedsRead} ACRIS deeds for ${recordsFetched} lots, up to the extract of ${position.extractDate.slice(0, 10)}.` +
      (reachedLastDeed ? "" : " The next run reads the rest."),
    sourceTable: "building_attributes_and_freshness",
    sourceTitle: "NYC ACRIS Real Property Master & Legals (Socrata)",
    sourceUrl: ACRIS_MASTER_BASE,
  };
};

export const PIPELINE_HANDLERS: Record<string, PipelineHandler> = {
  "nychdc-rerentals": runNychdcRerentals,
  "housing-connect-lotteries": runHousingConnectLotteries,
  "citibike-stations": runCitibikeStations,
  "hpd-building-record": runHpdBuildingRecord,
  "acris-recent-deeds": runAcrisRecentDeeds,
  "housinganywhere-nyc": runHousingAnywhereNyc,
  "building-signals": runBuildingSignals,
  "avalonbay-communities": runAvalonBay,
  rockrose: runRockrose,
  "related-rentals": runRelatedRentals,
  "stonehenge-nyc": runStonehengeNyc,
  udr: runUdr,
  "telegram-rerentalalert": runTelegramRerentalAlert,
  "telegram-brokeririna": runTelegramBrokerIrina,
  "telegram-aptforrentny": runTelegramAptForRentNy,
  "hpd-official-lists": runHpdOfficialLists,
};
