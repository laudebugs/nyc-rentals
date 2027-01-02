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
    lotteryStartDate: null,
    lotteryEndDate: null,
    communityBoard: null,
    lotteryShares: {
      mobility: null,
      visionHearing: null,
      communityBoard: null,
      cityWorkers: null,
      publicHousing: null,
      seniors: null,
    },
    rentMin: 1000 + index,
    rentMax: null,
    incomeMin: 40_000,
    incomeMax: 90_000,
    homes: [],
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

async function openPage(page: Page, opportunities = OPPORTUNITIES): Promise<URLSearchParams[]> {
  const queries: URLSearchParams[] = [];
  await stubMap(page);
  await page.route("**/api/affordable?*", (route) => {
    queries.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ json: { total: opportunities.length, opportunities } });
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

test("a household size and an income show which homes fit, and the panel holds every limit", async ({ page }) => {
  const home = (beds: number, incomeMin: number, incomeMax: number) => ({
    beds: [beds],
    amiPercent: 60,
    rentMin: 1500 + beds * 300,
    rentMax: 1500 + beds * 300,
    households: [{ sizeMin: 2, sizeMax: 2, incomeMin, incomeMax }],
  });
  const withHomes = { ...opportunity(1), homes: [home(0, 30_000, 50_000), home(1, 65_418, 81_420)] };
  const queries = await openPage(page, [withHomes]);

  await page.getByRole("combobox", { name: "Household size" }).click();
  await page.getByRole("option", { name: "2 people" }).click();
  await page.getByRole("combobox", { name: "Household income" }).fill("70000");
  await expect.poll(() => queries.at(-1)?.toString()).toContain("household=2&income=70000");
  await expect(page.getByText("Your size and income fit: 1 bed for $1,800 a month")).toBeVisible();

  // With the keyboard only.
  await page.getByText("Homes and income limits").focus();
  await page.keyboard.press("Enter");
  const kinds = page.locator(".opportunity-homes section");
  await expect(kinds.first()).toContainText("$65,418 to $81,420");
  await expect(kinds.last()).toContainText("$30,000 to $50,000");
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

  test("the suggestions stay below the income while the keyboard covers half the screen", async ({ page }) => {
    await openPage(page);
    const income = page.getByRole("combobox", { name: "Household income" });
    await income.click();
    const list = page.getByRole("listbox", { name: "Household income" });
    await expect(list).toBeVisible();
    // A browser test has no on-screen keyboard, but the visible part of the page shrinks in the same way.
    await page.setViewportSize({ width: 360, height: 380 });
    await expect(income).toBeInViewport({ ratio: 1 });
    await expect(list).toBeInViewport({ ratio: 1 });
    const field = await income.boundingBox();
    expect((await list.boundingBox())?.y).toBeGreaterThanOrEqual((field?.y ?? 0) + (field?.height ?? 0));
    await page.getByRole("option", { name: "$60,000" }).click();
    await expect(income).toHaveValue("$60,000");
  });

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
