interface Point {
  latitude: number;
  longitude: number;
}

const EARTH_RADIUS_MILES = 3958.8;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Miles in a straight line. A walk along the streets is longer. */
export function milesBetween(one: Point, other: Point): number {
  const northSouth = toRadians(other.latitude - one.latitude);
  const eastWest = toRadians(other.longitude - one.longitude);
  const haversine =
    Math.sin(northSouth / 2) ** 2 +
    Math.cos(toRadians(one.latitude)) * Math.cos(toRadians(other.latitude)) * Math.sin(eastWest / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(haversine));
}

export const formatMiles = (miles: number): string =>
  miles < 0.1 ? "Less than 0.1 miles away" : `${miles.toFixed(1)} miles away`;
