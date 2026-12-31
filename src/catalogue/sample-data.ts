import type { HomeSummary } from "../components/HomeRow";
import homes from "./homes.json";

/** The day the sample was taken. Pages of the app pass the real day. */
export const SAMPLE_DAY = "2026-12-31";

/** A home of the sample. A value that the listing does not state is null. */
export interface SampleHome {
  id: string;
  home: string;
  area: string;
  boro: string;
  rent: number;
  beds: number | null;
  sqft: number | null;
  opens: string | null;
  walk: number;
  stop: string;
  lines: string[];
  by: string;
  mgr: string | null;
  stab: boolean;
  seen: string;
}

export const SAMPLE_HOMES: readonly SampleHome[] = homes;

export const HOME_ROWS: Record<"plain" | "unknownDay" | "studio" | "notForRent", HomeSummary> = {
  plain: {
    address: "250 West 50 St, 08J",
    area: "Midtown West",
    size: "1 bed, 666 sq ft",
    rent: 4574,
    opens: "2027-01-04",
  },
  unknownDay: {
    address: "10 Barclay St, 38F",
    area: "Financial District",
    size: "1 bed, 1 bath",
    rent: 4595,
    opens: null,
  },
  studio: { address: "1434 York Ave, 2", area: "Upper East Side", size: "Studio, 1 bath", rent: 2795, opens: null },
  notForRent: {
    address: "250 West 50 St, 12C",
    area: "Midtown West",
    size: "1 bed, 1 bath",
    rent: null,
    lastRent: 4750,
    opens: null,
  },
};
