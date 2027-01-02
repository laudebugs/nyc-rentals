export function formatBeds(beds: number): string {
  if (beds === 0) return "Studio";
  return beds === 1 ? "1 bed" : `${beds} beds`;
}
