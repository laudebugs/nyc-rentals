/** Which color family of tokens.css each line belongs to. */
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
} as const;

export type SubwayLine = keyof typeof FAMILY;

export const isSubwayLine = (line: string): line is SubwayLine => Object.hasOwn(FAMILY, line);

/** The bullets of the lines that stop at a station. */
export function SubwayLines({ lines }: { lines: readonly SubwayLine[] }) {
  return (
    <span className="bullets" role="img" aria-label={`Lines ${lines.join(", ")}`}>
      {lines.map((line) => (
        <span key={line} className={`bullet bullet-${FAMILY[line]}`}>
          {line}
        </span>
      ))}
    </span>
  );
}
