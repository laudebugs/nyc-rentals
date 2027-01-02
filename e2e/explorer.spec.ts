import { expect, type Page, test } from "@playwright/test";
import type { BuildingDetailResponse, BuildingSearchItem, BuildingSearchResponse } from "../src/shared/types";
import { buildingDetail } from "../test/web/building-detail-fixture";
import { breakMap, stubMap } from "./map-stub";
import { brokenMarkup, faintTexts, sidewaysScroll, smallTargets } from "./page-checks";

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
  await stubMap(page);
  await page.route("**/api/managers", (route) => route.fulfill({ json: { total: 0, managers: [] } }));
  await page.route("**/api/buildings/*", (route) => {
    const bbl = new URL(route.request().url()).pathname.split("/").at(-1);
    const found = BUILDINGS.find((one) => one.bbl === bbl);
    const { building: blank, ...rest } = buildingDetail();
    const detail: BuildingDetailResponse = { ...rest, building: { ...blank, ...found } };
    return route.fulfill({ json: detail });
  });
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

/** Longer than a text field waits before it applies what was typed. */
const TYPING_PAUSE_MS = 500;
const CLOSE_BY = "/?at=40.7075,-74.0075,15.5";

test("a pin opens the details of its building, and the address bar remembers it", async ({ page }) => {
  await answerFromFixtures(page);
  await page.goto(CLOSE_BY);
  const map = page.getByRole("region", { name: "Map of buildings" });
  await map.getByRole("button", { name: "66 Pine Street" }).click();
  const details = page.getByRole("region", { name: "Building details" });
  await expect(details.getByRole("heading", { name: "66 Pine Street" })).toBeVisible();
  // Its only home opens later, which the pin shows with a clock on white.
  await expect(map.locator(".map-pin.later")).toHaveText("$4,925");

  await page.reload();
  await expect(details.getByRole("heading", { name: "66 Pine Street" })).toBeVisible();
  await expect(map.locator(".map-pin.chosen")).toHaveCount(1);
});

test("a scroll that starts on a pin zooms the map, and an address or the device can place the person", async ({
  page,
  context,
}) => {
  await answerFromFixtures(page);
  const transitFiles = await stubMap(page);
  const suggestion = {
    kind: "building",
    bbl: "1000410001",
    address: "66 PINE STREET",
    borough: "Manhattan",
    zipcode: "10005",
    homes: 650,
    homesToRent: 1,
    latitude: 40.7064,
    longitude: -74.0077,
  };
  await page.route("**/api/suggest?*", (route) => route.fulfill({ json: { suggestions: [suggestion] } }));
  await page.goto(CLOSE_BY);
  const map = page.getByRole("region", { name: "Map of buildings" });
  const zoomNow = () => Number(new URL(page.url()).searchParams.get("at")?.split(",")[2]);
  await map.getByRole("button", { name: "66 Pine Street" }).hover();
  await page.mouse.wheel(0, -400);
  await expect.poll(zoomNow).toBeGreaterThan(15.5);
  expect(transitFiles).not.toContain("/map/transit/bus-routes.geojson");
  await page.getByRole("button", { name: "Bus", exact: true }).click();
  await expect.poll(() => transitFiles).toContain("/map/transit/bus-routes.geojson");

  await page.getByLabel("Address, ZIP code or manager").fill("66 pine");
  await page.getByRole("option", { name: /66 Pine Street.*Building/ }).click();
  await expect(page.getByRole("heading", { name: "66 Pine Street" })).toBeVisible();
  await expect(map.getByRole("img", { name: "66 Pine Street" })).toBeVisible();

  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 40.7086, longitude: -74.0065 });
  await map.getByRole("button", { name: "Show my location" }).click();
  await expect(map.getByRole("img", { name: "Your location" })).toBeVisible();
});

test("owner and train filters narrow the map and the list together", async ({ page }) => {
  const queries = await answerFromFixtures(page);
  // The router keeps the values that it does not know. None of them may reach the API.
  await page.goto(`${CLOSE_BY}&minRent=abc&page=-3`);
  const pins = page.locator(".map-pins button");
  await expect(pins).toHaveCount(3);
  await page.getByRole("button", { name: "Small landlords" }).click();
  await expect(pins).toHaveCount(2);
  await expect(page.getByText("2 Gold Street")).toHaveCount(0);

  await page.getByRole("button", { name: "More filters" }).click();
  await page.getByRole("combobox", { name: "Train at the nearest station" }).click();
  await page.getByRole("option", { name: "G train" }).click();
  await expect.poll(() => queries.at(-1)?.get("transitLine")).toBe("G");
  expect(queries.at(-1)?.get("ownerTier")).toBe("single-building,small");
  expect(queries.at(-1)?.get("transitMode")).toBe("subway");

  expect(queries.some((query) => query.has("minRent") || query.get("offset")?.startsWith("-"))).toBe(false);

  // Text still waiting to be applied neither survives "Clear all" nor brings the person back to the page.
  const addressBox = page.getByLabel("Address, ZIP code or manager");
  await addressBox.fill("Gold");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(pins).toHaveCount(3);
  await expect(addressBox).toHaveValue("");
  await addressBox.fill("Pine");
  await page.getByRole("link", { name: "Managers" }).first().click();
  await expect(page.getByRole("heading", { name: "0 managers that rent direct" })).toBeVisible();
  await page.waitForTimeout(TYPING_PAUSE_MS);
  expect(new URL(page.url()).pathname).toBe("/managers");
});

test.describe("on a phone", () => {
  // Controls grow to finger size only where the screen takes touch.
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

  test("without a map, the list still works from the keyboard on a phone", async ({ page }) => {
    await answerFromFixtures(page);
    await breakMap(page);
    await page.goto("/");
    await expect(page.getByText("The map did not load")).toBeVisible();

    await page.getByRole("button", { name: "List", exact: true }).press("Enter");
    const row = page.getByRole("button", { name: /^2 Gold Street/ });
    await row.press("Enter");
    await expect(page.getByRole("heading", { name: "2 Gold Street" })).toBeFocused();

    expect(await sidewaysScroll(page)).toBe(0);
    expect(await faintTexts(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await brokenMarkup(page)).toEqual([]);
  });

  test("the head of the filter sheet does not cover the rent field, and the list does not cover the head", async ({
    page,
  }) => {
    await answerFromFixtures(page);
    await breakMap(page);
    await page.goto("/");
    await page.getByRole("button", { name: /^Filters/ }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    const rent = sheet.getByRole("combobox", { name: "Rent up to" });
    await rent.click();
    await page.setViewportSize({ width: 360, height: 420 });
    const head = await sheet.locator(".sheet-head").boundingBox();
    await expect
      .poll(async () => (await sheet.getByText("Rent up to").boundingBox())?.y)
      .toBeGreaterThanOrEqual((head?.y ?? 0) + (head?.height ?? 0));
    await expect(sheet.getByRole("listbox")).toBeVisible();

    await sheet.evaluate((element) => element.scrollBy(0, 100));
    await sheet.getByRole("button", { name: "Close filters" }).click();
    await expect(sheet).toBeHidden();
  });
});
