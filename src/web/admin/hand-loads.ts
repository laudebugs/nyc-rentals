import type { MetaResponse } from "../../shared/types";

type DataSource = MetaResponse["sources"][number];

interface HandLoad {
  name: string;
  /** What the app uses the data for. */
  use: string;
  /** The script that fetches or packs the data, from the root of the repository. */
  script: string;
  /** The row in `data_sources` that records the load, its day and its address. Null when the script records nothing. */
  sourceId: string | null;
  /** Only for a load without a record. */
  sourceUrl?: string;
}

/** All data that a person loads. No schedule refreshes it, so it stays as it is until somebody runs the script. */
export const HAND_LOADS: readonly HandLoad[] = [
  {
    name: "Buildings",
    use: "Address, size, age and owner of each building, from PLUTO.",
    script: "scripts/ingest/build_seed.mjs",
    sourceId: "pluto-geo",
  },
  {
    name: "Managers and owners",
    use: "The people and firms that each building registered with the city, and contact details collected for them.",
    script: "scripts/ingest/build_seed.mjs",
    sourceId: "managing-agents",
  },
  {
    name: "Listings from other sites",
    use: "Homes for rent on every site except HousingAnywhere, which has a job above.",
    script: "scripts/ingest/build_seed.mjs",
    sourceId: "listings-current",
  },
  {
    name: "Rent that people pay",
    use: "Middle rent in each census tract, from the census survey.",
    script: "scripts/ingest/ingest_rent_benchmarks.mjs",
    sourceId: "acs-rent-paid",
  },
  {
    name: "Asking rents by month",
    use: "Rent trends and cheaper seasons, from StreetEasy.",
    script: "scripts/ingest/ingest_rent_benchmarks.mjs",
    sourceId: "streeteasy-trends",
  },
  {
    name: "Voucher rents by ZIP code",
    use: "The government’s rent for each ZIP code and home size, from HUD.",
    script: "scripts/ingest/ingest_rent_benchmarks.mjs",
    sourceId: "hud-safmr",
  },
  {
    name: "Subway, bus, rail, ferry and Citi Bike",
    use: "Lines and stops on the map, and the walk from each building.",
    script: "scripts/ingest/ingest_transit.mjs",
    sourceId: "nyc-transit-layers",
  },
  {
    name: "Census tract of each building",
    use: "Ties a building to the rent that people pay around it.",
    script: "scripts/ingest/ingest_census_tracts.mjs",
    sourceUrl: "https://data.cityofnewyork.us/resource/64uk-42ks",
    sourceId: null,
  },
  {
    name: "Leasing pages, managers’ rules and amenities",
    use: "Where to apply, what managers ask for, and what a building offers.",
    script: "scripts/ingest/ingest_enrichment.mjs",
    sourceId: null,
  },
  {
    name: "Affordable and public housing",
    use: "Public housing, Mitchell-Lama, homes that the city paid towards, and who markets them. Jobs refresh only lotteries and re-rentals.",
    script: "scripts/ingest/ingest_enrichment.mjs",
    sourceId: null,
  },
  {
    name: "Older deeds and electricity billing",
    use: "The last deed before the daily job began, and buildings that bill for electricity themselves.",
    script: "scripts/ingest/ingest_enrichment.mjs",
    sourceId: null,
  },
  {
    name: "Street map",
    use: "The background of the map, from OpenStreetMap.",
    script: "scripts/map/extract.sh",
    sourceUrl: "https://docs.protomaps.com/basemaps/downloads",
    sourceId: null,
  },
];

/**
 * Records of the first load of violations, heat complaints and bedbugs. The daily job keeps a record of its own, so
 * these only grow old.
 */
export const REPLACED_SOURCE_IDS: readonly string[] = [
  "hpd-open-violations",
  "hpd-heat-complaints",
  "hpd-bedbug-reports",
];

export interface SplitSources {
  /** Each load by hand, with its record when there is one. */
  byHand: { load: HandLoad; source: DataSource | null }[];
  /** What the scheduled jobs recorded, and any record that this file does not know. */
  byJobs: DataSource[];
}

export function splitSources(sources: readonly DataSource[]): SplitSources {
  const handLoadIds = new Set(HAND_LOADS.flatMap(({ sourceId }) => sourceId ?? []));
  return {
    byHand: HAND_LOADS.map((load) => ({
      load,
      source: sources.find(({ sourceId }) => sourceId === load.sourceId) ?? null,
    })),
    byJobs: sources.filter(({ sourceId }) => !handLoadIds.has(sourceId) && !REPLACED_SOURCE_IDS.includes(sourceId)),
  };
}
