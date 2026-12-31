import { expect, type Page, test } from "@playwright/test";
import type { BuildingDetailResponse, BuildingSearchResponse } from "../src/shared/types";
import { AGENT, buildingDetail, HOME } from "../test/web/building-detail-fixture";
import { brokenMarkup, faintTexts, sidewaysScroll, smallTargets } from "./page-checks";

/** Answers every search with one building, and its details with `detail`. */
async function answerWith(page: Page, detail: BuildingDetailResponse) {
  const found: BuildingSearchResponse = {
    mode: "buildings",
    total: 1,
    summary: { rentStabilized: 0, withListings: 0, withContact: 0, voucherFiscalYear: null },
    limit: 50,
    offset: 0,
    buildings: [{ ...detail.building, isCityFinanced: false, matchingHomes: null }],
  };
  await page.route("**/map/styles/*.json", (route) => route.fulfill({ status: 500 }));
  await page.route("**/api/managers", (route) => route.fulfill({ json: { total: 0, managers: [] } }));
  await page.route("**/api/buildings?*", (route) => route.fulfill({ json: found }));
  await page.route("**/api/buildings/*", (route) => route.fulfill({ json: detail }));
}

const drawerOf = (page: Page) => page.getByRole("region", { name: "Building details" });

test.describe("on a phone", () => {
  // Controls grow to finger size only where the screen takes touch.
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

  test("a building with nothing listed still leads to a message for its manager", async ({ page }) => {
    await answerWith(page, buildingDetail({ entities: [{ ...AGENT, businessEmail: "info@rose.test" }] }));
    await page.goto("/?view=list");
    await page.getByRole("button", { name: /^66 Pine Street/ }).click();
    const drawer = drawerOf(page);
    await expect(drawer).toContainText("No home listed now");
    await drawer.getByRole("button", { name: "Write to them" }).click();
    await drawer.getByLabel("Your name").fill("Sam");
    await expect(drawer.getByLabel("Message")).toHaveValue(/at 66 Pine Street[\s\S]*Sam$/);
    const email = await drawer.getByRole("link", { name: "Write the email" }).getAttribute("href");
    expect(email).toMatch(/^mailto:info@rose\.test\?subject=.*Sam$/);

    expect(await sidewaysScroll(page)).toBe(0);
    expect(await faintTexts(page)).toEqual([]);
    expect(await smallTargets(page)).toEqual([]);
    expect(await brokenMarkup(page)).toEqual([]);

    await page.goBack();
    await expect(page.getByRole("button", { name: /^66 Pine Street/ })).toBeVisible();
  });
});

test("a broker's listing says so, and a question about it goes to the broker", async ({ page }) => {
  const listing = { ...HOME, listerName: "Olivia Illouz", listerContact: "+19174508178" };
  await answerWith(page, buildingDetail({ entities: [AGENT], listings: [listing] }));
  await page.goto("/?building=1000410001");
  const drawer = drawerOf(page);
  await expect(drawer.getByRole("listitem").filter({ hasText: "Apt 12B" })).toContainText("Broker listing");
  await expect(drawer).toContainText("Ask who signs the lease");
  await drawer.getByRole("button", { name: "Ask about Apt 12B" }).click();
  await expect(drawer.getByRole("heading", { name: "Write to Olivia Illouz" })).toBeInViewport();
  await expect(drawer.getByRole("link", { name: "Text it" })).toHaveAttribute("href", /^sms:\+19174508178/);
  await expect(drawer.getByRole("link", { name: "Call" })).toHaveAttribute("href", "tel:+19174508178");
});

test("Escape closes the details and gives the keyboard back to the row", async ({ page }) => {
  await answerWith(page, buildingDetail());
  await page.goto("/");
  const row = page.getByRole("button", { name: /^66 Pine Street/ });
  await row.press("Enter");
  await expect(drawerOf(page).getByRole("heading", { name: "66 Pine Street" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawerOf(page)).toHaveCount(0);
  await expect(row).toBeFocused();
});
