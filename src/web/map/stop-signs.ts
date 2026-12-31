import { type SubwayLine, signsOf } from "../../lib/subway";

/** The signs of a stop's lines. A map tile holds the list as its JSON text. */
export function readStopSigns(lines: unknown): SubwayLine[] {
  if (Array.isArray(lines)) return signsOf(lines.map(String));
  try {
    const parsed: unknown = JSON.parse(String(lines));
    return Array.isArray(parsed) ? signsOf(parsed.map(String)) : [];
  } catch {
    return [];
  }
}
