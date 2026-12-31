/** Reads the city's datasets, and finds the building in our table that a city row is about. */
import { buildSocrataUrl, fetchCsvRows, type StandaloneFetch } from "./pipeline-helpers";

/** Far above the largest answer, 760,815 bedbug reports on 2026-12-31. Without a limit the city sends 1,000 rows. */
const CITY_ROW_LIMIT = 5_000_000;
/** The largest answer took 16 seconds on 2026-12-31, and a slow day at the city can take several times that. */
const CITY_TIMEOUT_MS = 180_000;
/** The city writes a borough and six zeros when it knows no BIN. */
const PLACEHOLDER_BIN = /^\d000000$/;
/** Keeps each D1 answer far below its limit of 50 MB. */
const BUILDINGS_PER_READ = 50_000;

export interface Building {
  bbl: string;
  /** The Department of Buildings' number. */
  bin: string | null;
  hpdBuildingId: string | null;
  /** On the HPD register. As in the importer, either HPD ID is enough. */
  isRegistered: boolean;
}

/** The ways in which a city row can name its building. Socrata leaves out a column that is empty. */
export interface BuildingReference {
  hpdBuildingId?: string;
  bin?: string;
  bbl?: string;
  /** Built from the row's borough, block and lot. */
  lotBbl?: string | null;
}

export type FindBbl = (reference: BuildingReference) => string | null;

export async function loadBuildings(db: D1Database): Promise<Building[]> {
  const buildings: Building[] = [];
  let lastBbl = "";
  while (true) {
    const { results } = await db
      .prepare(
        `SELECT bbl, bin, hpd_building_id, (hpd_building_id IS NOT NULL OR hpd_registration_id IS NOT NULL) AS is_registered
         FROM buildings WHERE bbl > ? ORDER BY bbl LIMIT ?`,
      )
      .bind(lastBbl, BUILDINGS_PER_READ)
      .all<{ bbl: string; bin: string | null; hpd_building_id: string | null; is_registered: number }>();
    for (const row of results) {
      buildings.push({
        bbl: row.bbl,
        bin: row.bin,
        hpdBuildingId: row.hpd_building_id,
        isRegistered: row.is_registered === 1,
      });
    }
    const lastRow = results.at(-1);
    if (!lastRow || results.length < BUILDINGS_PER_READ) return buildings;
    lastBbl = lastRow.bbl;
  }
}

/**
 * Fails when the answer fills the limit, because rows may be missing and the counts would be too low. It also fails
 * when there are no rows. No dataset is ever empty citywide, and the run would set every building's counts to 0.
 */
export async function* fetchCityRows<Row>(
  fetchImpl: StandaloneFetch,
  datasetUrl: string,
  query: Record<string, string>,
): AsyncGenerator<Row[]> {
  const url = buildSocrataUrl(datasetUrl, { ...query, $limit: String(CITY_ROW_LIMIT) });
  let rowCount = 0;
  for await (const rows of fetchCsvRows<Row>(fetchImpl, url, CITY_TIMEOUT_MS)) {
    rowCount += rows.length;
    yield rows;
  }
  if (rowCount === 0) throw new Error(`${datasetUrl} returned no rows`);
  if (rowCount >= CITY_ROW_LIMIT) {
    throw new Error(`${datasetUrl} returned ${rowCount} rows, the most one request may return`);
  }
}

/** Returns the function that finds a row's building: by HPD building ID or BIN first, then BBL, then lot. */
export function createBblFinder(buildings: Building[]): FindBbl {
  const knownBbls = new Set<string>();
  const bblByHpdBuildingId = new Map<string, string>();
  const bblByBin = new Map<string, string>();
  for (const { bbl, bin, hpdBuildingId } of buildings) {
    knownBbls.add(bbl);
    if (hpdBuildingId) bblByHpdBuildingId.set(hpdBuildingId, bbl);
    if (bin && !PLACEHOLDER_BIN.test(bin)) bblByBin.set(bin, bbl);
  }

  return ({ hpdBuildingId, bin, bbl, lotBbl }) => {
    const bblOfId = hpdBuildingId ? bblByHpdBuildingId.get(hpdBuildingId) : undefined;
    if (bblOfId) return bblOfId;
    const bblOfBin = bin ? bblByBin.get(bin) : undefined;
    if (bblOfBin) return bblOfBin;
    if (bbl && knownBbls.has(bbl)) return bbl;
    if (lotBbl && knownBbls.has(lotBbl)) return lotBbl;
    return null;
  };
}
