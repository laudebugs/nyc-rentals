import type { LotteryShares } from "../../shared/types";
import { buildSocrataUrl, fetchJson, type StandaloneFetch, soqlText, toFiniteNumber } from "./pipeline-helpers";

const LOTTERY_BUILDINGS_URL = "https://data.cityofnewyork.us/resource/nibs-na6y.json";
const LOTTERY_BUILDING_LIMIT = 5_000;

interface LotteryBuildingRow {
  lottery_id: string;
  house_number?: string;
  street_name?: string;
  address_bbl?: string;
}

/** Both are null for a lottery with several buildings. */
export interface LotteryBuilding {
  bbl: string | null;
  address: string | null;
}

/**
 * Where each lottery is, by lottery ID. A new one can be missing, because the city fills this dataset later than its
 * list of lotteries.
 */
export async function fetchLotteryBuildings(
  fetchImpl: StandaloneFetch,
  lotteryIds: readonly string[],
): Promise<Map<string, LotteryBuilding>> {
  if (lotteryIds.length === 0) return new Map();
  const url = buildSocrataUrl(LOTTERY_BUILDINGS_URL, {
    $select: "lottery_id, house_number, street_name, address_bbl",
    $where: `lottery_id IN (${lotteryIds.map(soqlText).join(", ")})`,
    $limit: String(LOTTERY_BUILDING_LIMIT),
  });
  const rows = await fetchJson<LotteryBuildingRow[]>(fetchImpl, url);
  const rowsByLottery = new Map<string, LotteryBuildingRow[]>();
  for (const row of rows) rowsByLottery.set(row.lottery_id, [...(rowsByLottery.get(row.lottery_id) ?? []), row]);
  return new Map(
    [...rowsByLottery].flatMap(([lotteryId, [row, ...others]]) => {
      if (!row) return [];
      if (others.length > 0) return [[lotteryId, { bbl: null, address: null }]];
      const address = [row.house_number, row.street_name].filter(Boolean).join(" ").toUpperCase();
      const isBbl = row.address_bbl !== undefined && /^[1-5]\d{9}$/.test(row.address_bbl);
      return [[lotteryId, { bbl: isBbl ? (row.address_bbl ?? null) : null, address: address || null }]];
    }),
  );
}

export function readLotteryShares(row: Record<string, unknown>): LotteryShares {
  return {
    mobility: toFiniteNumber(row.lottery_mobility_percent),
    visionHearing: toFiniteNumber(row.lottery_vision_hearing_percent),
    communityBoard: toFiniteNumber(row.lottery_community_board_percent),
    cityWorkers: toFiniteNumber(row.lottery_municipal_employee_percent),
    publicHousing: toFiniteNumber(row.lottery_nycha_percent),
    seniors: toFiniteNumber(row.lottery_62_percent),
  };
}

/** Such as "208". The city has sent other values here, which would read as a board that does not exist. */
export function readCommunityBoard(raw: unknown): string | null {
  const board = String(raw ?? "");
  return /^[1-5]\d\d$/.test(board) ? board : null;
}
