import { expect, type Page, test } from "@playwright/test";
import type { BuildingDetailResponse, BuildingSearchItem, BuildingSearchResponse } from "../src/shared/types";
import { buildingDetail, HOME } from "../test/web/building-detail-fixture";
import { breakMap } from "./map-stub";
import { brokenMarkup, faintTexts, sidewaysScroll, smallTargets } from "./page-checks";

/** Five buildings on Pine Street, each with one home to rent. */
const DETAILS: BuildingDetailResponse[] = [1, 2, 3, 4, 5].map((number) => {
  const detail = buildingDetail({ listings: [{ ...HOME, rent: 3000 + number * 100 }] });
  return { ...detail, building: { ...detail.building, bbl: `100041000${number}`, address: `${number} PINE STREET` } };
});

async function openSearch(page: Page) {
  const buildings: BuildingSearchItem[] = DETAILS.map(({ building }) => ({
    ...building,
    isCityFinanced: false,
    matchingHomes: null,
  }));
  const found: BuildingSearchResponse = {
    mode: "buildings",
    total: buildings.length,
    summary: { rentStabilized: 0, withListings: 0, withContact: 0, voucherFiscalYear: null },
    limit: 50,
    offset: 0,
    buildings,
  };
  await breakMap(page);
  await page.route("**/api/managers", (route) => route.fulfill({ json: { total: 0, managers: [] } }));
  await page.route("**/api/buildings?*", (route) => route.fulfill({ json: found }));
  await page.route("**/api/buildings/*", (route) => {
    const detail = DETAILS.find(({ building }) => route.request().url().endsWith(building.bbl));
    return route.fulfill({ json: detail });
  });
  await page.goto("/?view=list");
}

const saveAll = async (page: Page) => {
  for (const number of [1, 2, 3, 4, 5]) await page.getByRole("button", { name: `Save ${number} Pine Street` }).click();
};

test("a saved building keeps its month, outreach and note, and comes back after a removal", async ({ page }) => {
  await openSearch(page);
  await page.getByRole("button", { name: /^1 Pine Street/ }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("combobox", { name: /^Move in/ }).click();
  const month = page.getByRole("option").nth(2);
  const monthName = (await month.textContent()) ?? "";
  await month.click();
  await page.getByRole("link", { name: "Saved buildings" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`^${monthName}`) })).toBeVisible();
  await page.getByRole("combobox", { name: /^How far along/ }).click();
  await page.getByRole("option", { name: "Toured" }).click();
  // Another month moves the row, and the keyboard goes with it.
  await page.getByRole("combobox", { name: /^Move in/ }).click();
  await page.getByRole("option", { name: "No month yet" }).click();
  await expect(page.getByRole("heading", { name: /^No month yet/ })).toBeVisible();
  await expect(page.getByRole("combobox", { name: /^Move in/ })).toBeFocused();
  await page.getByRole("button", { name: "Add the note about 1 Pine Street" }).click();
  await expect(page.getByLabel("Your note about 1 Pine Street")).toBeFocused();
  await page.keyboard.type("Quiet street");

  await page.reload();
  await expect(page.getByRole("combobox", { name: /^How far along/ })).toContainText("Toured");
  await expect(page.getByText("Quiet street")).toBeVisible();
  await page.getByRole("button", { name: "Remove 1 Pine Street" }).click();
  await expect(page.getByRole("heading", { name: "No saved buildings yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Search buildings" })).toBeFocused();
  // The chance to undo lasts on the next page too.
  await page.getByRole("link", { name: "Terms" }).first().click();
  await expect(page.getByRole("heading", { name: "Terms", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("link", { name: "Saved" }).first().click();
  await expect(page.getByText("Quiet street")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

  test("Compare takes four buildings, and refuses a fifth with a reason", async ({ page }) => {
    await openSearch(page);
    await saveAll(page);
    expect(await smallTargets(page)).toEqual([]);
    await page.goto("/saved");
    const boxes = page.getByRole("checkbox", { name: "Compare" });
    for (const index of [0, 1, 2, 3, 4]) await boxes.nth(index).click();
    await expect(boxes.nth(4)).toHaveAccessibleDescription(/Untick one first/);
    await expect(page.getByRole("alert").filter({ hasText: "Untick one first" })).toBeInViewport();
    await expect(boxes.nth(4)).not.toBeChecked();
    expect(await sidewaysScroll(page)).toBe(0);
    expect(await faintTexts(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await brokenMarkup(page)).toEqual([]);

    await page.getByRole("button", { name: /^Compare 4/ }).click();
    const table = page.getByRole("region", { name: "Saved buildings side by side" });
    await expect(table.getByRole("row", { name: /^Rent/ })).toContainText("$3,100 Lowest");
    await expect(table.getByRole("row", { name: /^Guarantor/ })).toContainText("Not stated");
    expect(await sidewaysScroll(page)).toBe(0);
    expect(await smallTargets(page)).toEqual([]);
    expect(await brokenMarkup(page)).toEqual([]);
  });
});
