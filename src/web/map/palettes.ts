/** The colors of the map itself. They differ from the app's paper and ink on purpose, so the map reads as a map. */
export interface MapPalette {
  land: string;
  building: string;
  buildingLine: string;
  water: string;
  waterLine: string;
  waterLabel: string;
  park: string;
  /** Draws the dots and the edge of a park, so it differs from land by more than its color. */
  parkLine: string;
  parkLabel: string;
  sand: string;
  /** Airports, rail yards and other ground without homes. */
  works: string;
  road: string;
  roadLine: string;
  highway: string;
  highwayLine: string;
  rail: string;
  label: string;
  roadLabel: string;
  bus: string;
  commuterRail: string;
  ferry: string;
  bike: string;
}

export type MapLook = "light" | "dark" | "light-contrast" | "dark-contrast";

const LIGHT: MapPalette = {
  land: "#eef1f3",
  building: "#cabdad",
  buildingLine: "#8d7e69",
  water: "#98c9ea",
  waterLine: "#2873a3",
  waterLabel: "#134b70",
  park: "#c3eab2",
  parkLine: "#44803a",
  parkLabel: "#255a1b",
  sand: "#f3e3b3",
  works: "#dadde6",
  road: "#ffffff",
  roadLine: "#98a4af",
  highway: "#ffd873",
  highwayLine: "#a67a12",
  rail: "#8b95a0",
  label: "#17202a",
  roadLabel: "#47525d",
  bus: "#2f6f8f",
  commuterRail: "#5a4a8c",
  ferry: "#00656f",
  bike: "#0055b8",
};

const DARK: MapPalette = {
  land: "#1b2229",
  building: "#4b5561",
  buildingLine: "#7f8c9a",
  water: "#0a3357",
  waterLine: "#4ba4d8",
  waterLabel: "#a5dafa",
  park: "#235a3b",
  parkLine: "#6dbd8d",
  parkLabel: "#aee5c4",
  sand: "#57502f",
  works: "#2b2f42",
  road: "#697682",
  roadLine: "#0e1317",
  highway: "#a07c28",
  highwayLine: "#0e1317",
  rail: "#7b8792",
  label: "#f1f5f8",
  roadLabel: "#ffffff",
  bus: "#6fb6d6",
  commuterRail: "#a99ae0",
  ferry: "#4cc2ce",
  bike: "#6fb0ff",
};

export const MAP_PALETTES: Record<MapLook, MapPalette> = {
  light: LIGHT,
  dark: DARK,
  "light-contrast": {
    ...LIGHT,
    land: "#ffffff",
    building: "#d3c7b6",
    buildingLine: "#5e5242",
    waterLine: "#0b4a73",
    parkLine: "#255a1b",
    roadLine: "#5b6670",
    highwayLine: "#5f4300",
    rail: "#4a545e",
    label: "#000000",
    roadLabel: "#20282f",
  },
  "dark-contrast": {
    ...DARK,
    land: "#000000",
    buildingLine: "#aab6c2",
    waterLine: "#8fd2fb",
    parkLine: "#8fe0b0",
    road: "#697682",
    rail: "#b5c0ca",
    label: "#ffffff",
    roadLabel: "#ffffff",
  },
};
