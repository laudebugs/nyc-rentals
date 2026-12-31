import { formatUsd } from "../../lib/money";
import type { Bbox } from "../../shared/types";
import { flag, knownValue, text, toQuery, wholeNumber, withoutBlanks } from "../lib/search-values";
import { TRANSIT_OVERLAY_LAYERS, type TransitOverlayMode } from "../map/maplibre";

export const BOROUGHS = ["Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"] as const;
export const SUBWAY_LINES = [..."1234567ACEBDFMGJZLNQRWS", "SIR"];
export const BUS_CLASSES = ["local", "sbs", "express"] as const;
export type BusClass = (typeof BUS_CLASSES)[number];

/** A value of the address bar and the words for it on the page. */
type Labels = Readonly<Record<string, string>>;

export const OWNER_SIZES: Labels = { small: "Small landlords", mid: "Mid-size owners", large: "Large portfolios" };
export const MANAGER_SIZES: Labels = {
  "self-managed": "No company named",
  small: "Small manager",
  "mid-size": "Mid-size manager",
  large: "Large manager",
  institutional: "Very large manager",
};
export const OPENINGS: Labels = {
  now: "Now",
  soon: "Now or within a month",
  "1-3": "In 1 to 3 months",
  "3-6": "In 3 to 6 months",
};
export const AFFORDABLE_KINDS: Labels = {
  stabilized: "Rent-stabilized",
  "housing-connect": "Open lottery",
  nychdc: "City re-rental",
  "mitchell-lama": "Mitchell-Lama",
  nycha: "Public housing",
  "nycha-private": "Public housing, private manager",
  production: "City-financed, openings not known",
};
export const INCOME_BANDS: Labels = {
  eli: "Extremely low income",
  vli: "Very low income",
  li: "Low income",
  mi: "Moderate income",
  mid: "Middle income",
};

/** The API's owner sizes behind each choice. A landlord with one building is a small one. */
const OWNER_TIERS: Labels = { small: "single-building,small", mid: "mid-size", large: "large" };
const OVERLAYS = Object.keys(TRANSIT_OVERLAY_LAYERS) as TransitOverlayMode[];
const NO_OVERLAYS = "none";

/** What the address bar holds. Several choices of one kind are one text, divided by commas. */
export interface ExplorerSearch {
  q?: string;
  borough?: string;
  minRent?: number;
  maxRent?: number;
  beds?: number;
  owners?: string;
  manager?: string;
  direct?: true;
  voucher?: true;
  affordable?: string;
  /** An income band such as "eli", not an amount. */
  band?: string;
  elevator?: true;
  newDeed?: true;
  contact?: true;
  toRent?: true;
  opens?: string;
  line?: string;
  walk?: number;
  minFloors?: number;
  maxFloors?: number;
  minUnits?: number;
  maxUnits?: number;
  /** The transit lines on the map, or `none`. Without it the subway shows. */
  layers?: string;
  buses?: string;
  /** Where the map looks, as `latitude,longitude,zoom`. */
  at?: string;
  page?: number;
  /** On a phone the map and the list do not fit together. Without it the map shows. */
  view?: "list";
  building?: string;
}

/** The keys that narrow the list. The others only change how the page looks. */
const FILTER_KEYS = [
  "q",
  "borough",
  "minRent",
  "maxRent",
  "beds",
  "owners",
  "manager",
  "direct",
  "voucher",
  "affordable",
  "band",
  "elevator",
  "newDeed",
  "contact",
  "toRent",
  "opens",
  "line",
  "walk",
  "minFloors",
  "maxFloors",
  "minUnits",
  "maxUnits",
] as const satisfies readonly (keyof ExplorerSearch)[];

export const readList = (text: string | undefined): string[] => (text ? text.split(",") : []);
export const writeList = (values: readonly string[]): string | undefined => values.join(",") || undefined;

function knownList(value: unknown, known: readonly string[]): string | undefined {
  return writeList(readList(typeof value === "string" ? value : undefined).filter((item) => known.includes(item)));
}

/** Puts the smaller number first, which the API insists on. The fields keep what the person typed. */
function inOrder(from: number | undefined, to: number | undefined): [number | undefined, number | undefined] {
  return from !== undefined && to !== undefined && from > to ? [to, from] : [from, to];
}

/** Reads the address bar. Anything it does not know is left out, so an old or mistyped link still opens. */
export function readExplorerSearch(raw: Record<string, unknown>): ExplorerSearch {
  return withoutBlanks({
    q: text(raw.q),
    borough: knownValue(raw.borough, BOROUGHS),
    minRent: wholeNumber(raw.minRent, 50_000),
    maxRent: wholeNumber(raw.maxRent, 50_000),
    beds: wholeNumber(raw.beds, 6),
    owners: knownList(raw.owners, Object.keys(OWNER_SIZES)),
    manager: knownValue(raw.manager, Object.keys(MANAGER_SIZES)),
    direct: flag(raw.direct),
    voucher: flag(raw.voucher),
    affordable: knownValue(raw.affordable, Object.keys(AFFORDABLE_KINDS)),
    band: knownValue(raw.band, Object.keys(INCOME_BANDS)),
    elevator: flag(raw.elevator),
    newDeed: flag(raw.newDeed),
    contact: flag(raw.contact),
    toRent: flag(raw.toRent),
    opens: knownValue(raw.opens, Object.keys(OPENINGS)),
    line: knownValue(raw.line, SUBWAY_LINES),
    walk: wholeNumber(raw.walk, 60) || undefined,
    minFloors: wholeNumber(raw.minFloors, 200),
    maxFloors: wholeNumber(raw.maxFloors, 200),
    minUnits: wholeNumber(raw.minUnits, 20_000),
    maxUnits: wholeNumber(raw.maxUnits, 20_000),
    layers: raw.layers === NO_OVERLAYS ? NO_OVERLAYS : knownList(raw.layers, OVERLAYS),
    buses: knownList(raw.buses, BUS_CLASSES),
    at: readMapView(text(raw.at)) ? text(raw.at) : undefined,
    page: wholeNumber(raw.page, 100_000) || undefined,
    view: raw.view === "list" ? ("list" as const) : undefined,
    building: /^\d{10}$/.test(text(raw.building) ?? "") ? text(raw.building) : undefined,
  });
}

/** The search without any filter, at the first page and with no building chosen. The map stays where it is. */
export function clearFilters(search: ExplorerSearch): ExplorerSearch {
  const { layers, buses, at, view } = search;
  return withoutBlanks({ layers, buses, at, view });
}

/** The search after a change. A new filter goes back to the first page and closes the chosen building. */
export function changeSearch(search: ExplorerSearch, change: ExplorerSearch): ExplorerSearch {
  const isNewResult = FILTER_KEYS.some((key) => key in change && change[key] !== search[key]);
  // Another part of the map holds other buildings, so an old page number may point past its end. A typed address is
  // looked for in the whole city, wherever the map is.
  const isNewArea = !search.q && search.at !== undefined && change.at !== undefined && change.at !== search.at;
  return withoutBlanks({
    ...search,
    ...(isNewResult || isNewArea ? { page: undefined } : {}),
    ...(isNewResult ? { building: undefined } : {}),
    ...change,
  });
}

/**
 * Whether a change opens the details, so the Back button closes them again. Going from one building to another adds no
 * step, or Back would walk through every building seen.
 */
export function opensBuilding(last: ExplorerSearch, next: ExplorerSearch): boolean {
  if (next.building === undefined) return false;
  // On a phone the details show only in place of the list.
  return last.building === undefined || (last.view !== "list" && next.view === "list");
}

export interface MapView {
  latitude: number;
  longitude: number;
  zoom: number;
}

export function readMapView(at: string | undefined): MapView | null {
  const [latitude, longitude, zoom, ...rest] = (at ?? "").split(",").map(Number);
  if (latitude === undefined || longitude === undefined || zoom === undefined || rest.length > 0) return null;
  const isOnEarth = Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  return isOnEarth && zoom >= 0 && zoom <= 22 ? { latitude, longitude, zoom } : null;
}

export const writeMapView = ({ latitude, longitude, zoom }: MapView): string =>
  `${latitude.toFixed(4)},${longitude.toFixed(4)},${zoom.toFixed(1)}`;

export function readOverlays(search: ExplorerSearch): TransitOverlayMode[] {
  if (search.layers === undefined) return ["subway"];
  return OVERLAYS.filter((mode) => readList(search.layers).includes(mode));
}

export const writeOverlays = (modes: readonly TransitOverlayMode[]): string => writeList(modes) ?? NO_OVERLAYS;

/** Every bus shows until the person picks some. */
export function readBusClasses(search: ExplorerSearch): readonly BusClass[] {
  const chosen = BUS_CLASSES.filter((busClass) => readList(search.buses).includes(busClass));
  return chosen.length > 0 ? chosen : BUS_CLASSES;
}

/** The filters that both kinds of listing know. */
function sharedFilters({ q, borough, beds, opens, ...search }: ExplorerSearch) {
  const [minRent, maxRent] = inOrder(search.minRent, search.maxRent);
  return { q, borough, minRent, maxRent, beds, opens };
}

/** The filters for `/api/buildings`. A typed address is looked for in the whole city, not only on the map. */
export function buildingsQuery(search: ExplorerSearch, bounds: Bbox | null): URLSearchParams {
  const [minFloors, maxFloors] = inOrder(search.minFloors, search.maxFloors);
  const [minUnits, maxUnits] = inOrder(search.minUnits, search.maxUnits);
  const needsSubway = search.line !== undefined || search.walk !== undefined;
  return toQuery({
    ...sharedFilters(search),
    ownerTier: writeList(readList(search.owners).map((size) => OWNER_TIERS[size] ?? size)),
    agentTier: search.manager,
    directLeasing: search.direct,
    underVoucherLimit: search.voucher,
    affordableType: search.affordable,
    amiTier: search.band,
    elevator: search.elevator,
    newDeed: search.newDeed,
    hasContact: search.contact,
    hasListings: search.toRent,
    transitMode: needsSubway ? "subway" : undefined,
    transitLine: search.line,
    maxWalkMin: search.walk,
    minFloors,
    maxFloors,
    minUnits,
    maxUnits,
    bbox:
      bounds && !search.q
        ? [bounds.west, bounds.south, bounds.east, bounds.north].map((degrees) => degrees.toFixed(5)).join(",")
        : undefined,
  });
}

export const areaListingsQuery = (search: ExplorerSearch): URLSearchParams => toQuery(sharedFilters(search));

function rangeWords(one: number | undefined, other: number | undefined, format: (value: number) => string) {
  const [from, to] = inOrder(one, other);
  if (from !== undefined && to !== undefined) return `${format(from)} to ${format(to)}`;
  if (from !== undefined) return `From ${format(from)}`;
  return to === undefined ? null : `Up to ${format(to)}`;
}

export interface ChosenFilter {
  id: string;
  label: string;
  /** The change that takes the filter away. */
  without: ExplorerSearch;
}

/** The filters in use, in words, each with the change that removes it. */
export function chosenFilters(search: ExplorerSearch): ChosenFilter[] {
  const found: ChosenFilter[] = [];
  const add = (label: string | null | undefined | false, ...keys: (keyof ExplorerSearch)[]) => {
    if (!label) return;
    found.push({ id: keys.join("-"), label, without: Object.fromEntries(keys.map((key) => [key, undefined])) });
  };
  const amount = (unit: string) => (value: number) => `${value.toLocaleString("en-US")} ${unit}`;
  add(search.q && `“${search.q}”`, "q");
  add(search.borough, "borough");
  add(rangeWords(search.minRent, search.maxRent, formatUsd), "minRent", "maxRent");
  add(search.beds !== undefined && formatBeds(search.beds), "beds");
  for (const size of readList(search.owners)) {
    const others = readList(search.owners).filter((other) => other !== size);
    found.push({ id: `owners-${size}`, label: OWNER_SIZES[size] ?? size, without: { owners: writeList(others) } });
  }
  add(MANAGER_SIZES[search.manager ?? ""], "manager");
  add(search.direct && "Rents direct", "direct");
  add(search.voucher && "Under voucher limit", "voucher");
  add(AFFORDABLE_KINDS[search.affordable ?? ""], "affordable");
  add(INCOME_BANDS[search.band ?? ""], "band");
  add(search.toRent && "Has homes to rent", "toRent");
  add(search.contact && "Phone or email found", "contact");
  add(search.elevator && "Elevator", "elevator");
  add(search.newDeed && "Sold lately", "newDeed");
  add(search.opens && `Opens ${(OPENINGS[search.opens] ?? "").toLowerCase()}`, "opens");
  add(search.line && `${search.line} at the nearest station`, "line");
  add(search.walk !== undefined && `${search.walk} minutes to the subway`, "walk");
  add(rangeWords(search.minFloors, search.maxFloors, amount("floors")), "minFloors", "maxFloors");
  add(rangeWords(search.minUnits, search.maxUnits, amount("homes")), "minUnits", "maxUnits");
  return found;
}

export function formatBeds(beds: number): string {
  if (beds === 0) return "Studio";
  return beds === 1 ? "1 bed" : `${beds} beds`;
}
