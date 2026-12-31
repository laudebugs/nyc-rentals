import { expect, type Page, test } from "@playwright/test";
import type { BuildingSearchItem, BuildingSearchResponse } from "../src/shared/types";
import { brokenMarkup, faintTexts, sidewaysScroll, smallTargets } from "./page-checks";

const BLANK_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: "land", type: "background", paint: { "background-color": "#e4e2da" } }],
};

function building(bbl: string, address: string, details: Partial<BuildingSearchItem> = {}): BuildingSearchItem {
  return {
    bbl,
    bin: null,
    borough: "Manhattan",
    address,
    zipcode: "10038",
    latitude: 40.708,
    longitude: -74.008,
    bldgClass: "D8",
    buildingCategory: "elevator",
    unitsRes: 650,
    numFloors: 51,
    yearBuilt: 2003,
    isCondo: false,
    rgbStabilized: true,
    ownerTier: "large",
    agentTier: "large",
    observedRentMin: null,
    observedRentMedian: null,
    observedRentMax: null,
    activeListingCount: 0,
    forwardDatedCount: 0,
    hasDirectContact: true,
    isCityFinanced: false,
    matchingHomes: null,
    ...details,
  };
}

const BUILDINGS = [
  building("1000770024", "2 GOLD STREET", { observedRentMin: 2879, observedRentMax: 5500, activeListingCount: 5 }),
  building("1000410001", "66 PINE STREET", {
    latitude: 40.7064,
    longitude: -74.0077,
    ownerTier: "single-building",
    observedRentMin: 4925,
    activeListingCount: 1,
    forwardDatedCount: 1,
  }),
  building("1000690001", "80 JOHN STREET", { latitude: 40.7086, longitude: -74.0065, ownerTier: "small" }),
];

/** Answers from the buildings above, and filters them by owner like the real API. Returns the queries it was asked. */
async function answerFromFixtures(page: Page): Promise<URLSearchParams[]> {
  const queries: URLSearchParams[] = [];
  await page.route("**/map/styles/*.json", (route) => route.fulfill({ json: BLANK_STYLE }));
  await page.route("**/api/buildings?*", (route) => {
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const owners = query.get("ownerTier")?.split(",");
    const found = BUILDINGS.filter(({ ownerTier }) => !owners || owners.includes(ownerTier));
    const answer: BuildingSearchResponse = {
      mode: "buildings",
      total: found.length,
      summary: { rentStabilized: found.length, withListings: 1, withContact: 1, voucherFiscalYear: null },
      limit: 50,
      offset: 0,
      buildings: found,
    };
    return route.fulfill({ json: answer });
  });
  return queries;
}

const CLOSE_BY = "/?at=40.7075,-74.0075,15.5";

test("a pin opens its row in the list, and the address bar remembers it", async ({ page }) => {
  await answerFromFixtures(page);
  await page.goto(CLOSE_BY);
  const map = page.getByRole("region", { name: "Map of buildings" });
  await map.getByRole("button", { name: "66 Pine Street" }).click();
  const row = page.getByRole("listitem").filter({ hasText: "66 Pine Street" });
  await expect(row.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  await expect(row).toContainText("Owns this building only");
  // Its only home opens later, which the pin shows with a dashed frame.
  await expect(map.locator(".map-pin.later")).toHaveText("$4,925");

  await page.reload();
  await expect(row.getByRole("button")).toHaveAttribute("aria-expanded", "true");
  await expect(map.locator(".map-pin.chosen")).toHaveCount(1);
});

test("owner and train filters narrow the map and the list together", async ({ page }) => {
  const queries = await answerFromFixtures(page);
  await page.goto(CLOSE_BY);
  const pins = page.locator(".map-pins button");
  await expect(pins).toHaveCount(3);
  await page.getByRole("button", { name: "Small landlords" }).click();
  await expect(pins).toHaveCount(2);
  await expect(page.getByText("2 Gold Street")).toHaveCount(0);

  await page.getByRole("button", { name: "More filters" }).click();
  await page.getByRole("combobox", { name: "Train at the nearest station" }).click();
  await page.getByRole("option", { name: "G", exact: true }).click();
  await expect.poll(() => queries.at(-1)?.get("transitLine")).toBe("G");
  expect(queries.at(-1)?.get("ownerTier")).toBe("single-building,small");
  expect(queries.at(-1)?.get("transitMode")).toBe("subway");

  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(pins).toHaveCount(3);
});

test.describe("on a phone", () => {
  // Controls grow to finger size only where the screen takes touch.
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

  test("without a map, the list still works from the keyboard on a phone", async ({ page }) => {
    await answerFromFixtures(page);
    await page.route("**/map/styles/*.json", (route) => route.fulfill({ status: 500 }));
    await page.goto("/");
    await expect(page.getByText("The map did not load")).toBeVisible();

    await page.getByRole("button", { name: "List", exact: true }).press("Enter");
    const row = page.getByRole("button", { name: /^2 Gold Street/ });
    await row.press("Enter");
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("definition").filter({ hasText: "51" })).toBeVisible();

    expect(await sidewaysScroll(page)).toBe(0);
    expect(await faintTexts(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await brokenMarkup(page)).toEqual([]);
  });
});
