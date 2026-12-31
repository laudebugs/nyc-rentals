/** Which color family of `tokens.css` each line belongs to. */
const FAMILY = {
  "1": "123",
  "2": "123",
  "3": "123",
  "4": "456",
  "5": "456",
  "6": "456",
  "7": "7",
  A: "ace",
  C: "ace",
  E: "ace",
  B: "bdfm",
  D: "bdfm",
  F: "bdfm",
  M: "bdfm",
  G: "g",
  J: "jz",
  Z: "jz",
  L: "l",
  S: "l",
  N: "nqrw",
  Q: "nqrw",
  R: "nqrw",
  W: "nqrw",
  SIR: "sir",
} as const;

export type SubwayLine = keyof typeof FAMILY;
type Family = (typeof FAMILY)[SubwayLine];

const isSubwayLine = (line: string): line is SubwayLine => Object.hasOwn(FAMILY, line);

export const familyOf = (line: SubwayLine): Family => FAMILY[line];

/** The signs to show for the lines of a stop. An express such as "6X" has the sign of its line, so "6, 6X" gives one. */
export function signsOf(lines: readonly string[]): SubwayLine[] {
  return [...new Set(lines.map((line) => line.replace(/X$/, "")))].filter(isSubwayLine);
}

/** The bullet colors of `tokens.css` again, for the map, whose pictures cannot read a CSS variable. */
export const FAMILY_COLORS: Readonly<Record<Family, string>> = {
  "123": "#d82233",
  "456": "#00803f",
  "7": "#9a38a1",
  ace: "#0062cf",
  bdfm: "#c24f00",
  g: "#5e7828",
  jz: "#8e5c33",
  l: "#66707a",
  nqrw: "#f6bc26",
  sir: "#0a4b8f",
};

/** The yellow signs have dark letters, and all others have white ones. */
export const letterColorOf = (line: SubwayLine): string => (familyOf(line) === "nqrw" ? "#111111" : "#ffffff");
