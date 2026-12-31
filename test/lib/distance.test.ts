import { expect, it } from "vitest";
import { formatMiles, milesBetween } from "../../src/lib/distance";

it("measures the way from Union Square to City Hall, and nothing from a place to itself", () => {
  const unionSquare = { latitude: 40.7359, longitude: -73.9911 };
  const cityHall = { latitude: 40.7127, longitude: -74.006 };
  expect(formatMiles(milesBetween(unionSquare, cityHall))).toBe("1.8 miles away");
  expect(formatMiles(milesBetween(cityHall, cityHall))).toBe("Less than 0.1 miles away");
});
