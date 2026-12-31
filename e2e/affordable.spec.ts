import { expect, type Page, test } from "@playwright/test";
import type { AffordableOpportunityItem } from "../src/shared/types";
import { stubMap } from "./map-stub";
import { sidewaysScroll, smallTargets } from "./page-checks";

function opportunity(index: number): AffordableOpportunityItem {
  return {
    pathwayId: `home-${index}`,
    bbl: null,
    projectName: `Building ${index}`,
    addressRaw: `${index} EXAMPLE STREET`,
    borough: "Brooklyn",
    latitude: 40.7 + index / 1000,
    longitude: -73.95,
    openNow: true,
    waitingList: false,
    lotteryEndDate: null,
    rentMin: 1000 + index,
    rentMax: null,
    incomeMin: 40_000,
    incomeMax: 90_000,
    bedSizes: [1],
    minAge: null,
    reservedFor: null,
    adaptedFor: null,
    applyPhone: null,
    applyEmail: null,
    lotteryUrl: null,
    sourceUrl: "https://example.com",
    pathwayKind: "nychdc-rerental",
    zip: null,
    isMitchellLama: false,
    isHousingConnectPql: false,
    nychdcRerental: true,
    isNycha: false,
    nychaPrivatelyManaged: false,
    extendedAffordability: false,
    amiUnits: { eli: null, vli: null, li: null, mi: null, mid: null },
    bedroomUnits: { studio: null, br1: 1, br2: null, br3: null, br4plus: null },
    totalAffordableUnits: null,
    noticeMonth: null,
    noticePdfUrl: null,
  };
}
const OPPORTUNITIES = Array.from({ length: 20 }, (_, index) => opportunity(index + 1));

async function openPage(page: Page): Promise<URLSearchParams[]> {
  const queries: URLSearchParams[] = [];
  await stubMap(page);
  await page.route("**/api/affordable?*", (route) => {
    queries.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: { total: OPPORTUNITIES.length, opportunities: OPPORTUNITIES } });
  });
  await page.goto("/affordable");
  await expect(page.getByRole("link", { name: "Building 1", exact: true })).toBeVisible();
  return queries;
}

test("the list scrolls under fixed filters, and an income can be picked after two digits", async ({ page }) => {
  const queries = await openPage(page);
  const map = page.getByRole("region", { name: /Map of affordable buildings/ });
  const income = page.getByRole("combobox", { name: "Household income" });
  await page.getByRole("link", { name: "Building 20" }).scrollIntoViewIfNeeded();
  await expect(income).toBeInViewport();
  await expect(map).toBeInViewport({ ratio: 1 });

  // The filters are in sight here, so the phone's way back to them is not.
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeHidden();

  const narrow = await map.boundingBox();
  await page.getByRole("button", { name: "Larger map" }).click();
  await expect.poll(async () => (await map.boundingBox())?.width).toBeGreaterThan((narrow?.width ?? 0) * 1.5);

  // "45" is no income yet, so it must not filter.
  await income.fill("45");
  await page.getByRole("option", { name: "$45,000" }).click();
  await expect(income).toHaveValue("$45,000");
  await expect.poll(() => queries.at(-1)?.get("income")).toBe("45000");
  expect(queries.map((query) => query.get("income"))).not.toContain("45");
});

test("the nearest building comes first once the device tells where it is", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 40.7201, longitude: -73.95 });
  await openPage(page);
  await page.getByRole("button", { name: "Use my location" }).click();
  const first = page.locator(".opportunity").first();
  await expect(first).toContainText("Building 20");
  await expect(first).toContainText("Less than 0.1 miles away");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("a note explains the terms and every term has its place on one page", async ({ page }) => {
    await openPage(page);
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /What does this mean/ }).click();
    const note = page.getByRole("dialog", { name: "How to apply" });
    await expect(note).toContainText("No home is free");
    await page.keyboard.press("Escape");
    await expect(note).toBeHidden();
    expect(await sidewaysScroll(page)).toBe(0);
    await page.goto("/terms#mitchell-lama");
    await expect(page.locator("#mitchell-lama")).toBeInViewport();
    expect(await sidewaysScroll(page)).toBe(0);
    expect(await smallTargets(page)).toEqual([]);
  });
});
