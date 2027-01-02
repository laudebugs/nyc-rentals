import { expect, type Page, test } from "@playwright/test";
import { openGroup } from "./page-checks";

const rowsOf = (page: Page) => page.locator("table.grid tbody tr");
const cellTexts = (page: Page, column: number) =>
  page.locator(`table.grid tbody td:nth-child(${column})`).allInnerTexts();
const amounts = (texts: string[]) => texts.map((text) => Number(text.replace(/\D/g, "")));
const RENT_COLUMN = 4;

test.describe("on a wide screen", () => {
  test.beforeEach(({ page }) => openGroup(page, "table"));

  test("sorts by a column, and by a second one with Shift", async ({ page }) => {
    await page.getByRole("button", { name: "Rent", exact: true }).click();
    await expect(page.getByRole("columnheader", { name: /Rent/ })).toHaveAttribute("aria-sort", "ascending");
    const rents = amounts(await cellTexts(page, RENT_COLUMN));
    expect(rents).toEqual([...rents].sort((a, b) => a - b));
    await page.getByRole("button", { name: /^Size/ }).click({ modifiers: ["Shift"] });
    await expect(page.locator("th[aria-sort]")).toHaveCount(2);
    // The first column leads, so the rents stay in order.
    expect(amounts(await cellTexts(page, RENT_COLUMN))).toEqual(rents);
  });

  test("searches, filters and clears", async ({ page }) => {
    // Every filter is in sight here, so the phone's button for them is not.
    await expect(page.getByRole("button", { name: "Filters" })).toBeHidden();
    await page.getByLabel("Search these homes").fill("vivmark");
    await expect(page.getByRole("status").filter({ hasText: / of \d+$/ })).not.toHaveText(/of 72$/);
    await page.getByRole("button", { name: /^Rent: / }).click();
    await page.getByRole("combobox", { name: "To", exact: true }).fill("4k");
    // Closing the suggestions and then the panel at once must not lose what was typed.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Rent" })).toBeHidden();
    await expect(page.getByText("Up to $4,000").first()).toBeVisible();
    for (const rent of amounts(await cellTexts(page, RENT_COLUMN))) expect(rent).toBeLessThanOrEqual(4000);
    await page.getByRole("button", { name: "Clear all" }).first().click();
    await expect(page.getByText("1 to 12 of 72")).toBeVisible();
    await expect(page.getByLabel("Search these homes")).toBeFocused();
    await page.getByLabel("Search these homes").fill("zzzz");
    await expect(page.getByRole("heading", { name: "No homes match" })).toBeVisible();
  });

  test("chooses a range with Shift, and counts only rows in sight", async ({ page }) => {
    const boxes = rowsOf(page).getByRole("checkbox");
    await boxes.nth(0).click();
    await boxes.nth(3).click({ modifiers: ["Shift"] });
    await expect(page.getByText("4 homes chosen")).toBeVisible();
    await page.getByRole("button", { name: "Compare", exact: true }).click();
    await expect(page.getByText("4 in compare")).toBeVisible();
    await boxes.nth(4).click();
    await expect(page.getByRole("button", { name: "Compare takes 4 at most" })).toBeDisabled();
    await page.getByLabel("Search these homes").fill("zzzz");
    await expect(page.getByText("homes chosen")).toBeHidden();
  });

  test("turns pages, and hides, moves and widens columns", async ({ page }) => {
    const next = page.getByRole("button", { name: "Page after" });
    for (let turn = 1; turn < 6; turn += 1) await next.click();
    await expect(page.getByText("Page 6 of 6")).toBeVisible();
    await expect(page.getByRole("button", { name: "Page before" })).toBeFocused();

    await page.getByRole("button", { name: "Columns" }).click();
    await page.getByRole("checkbox", { name: "Rent" }).uncheck();
    await expect(page.getByRole("columnheader", { name: "Rent" })).toHaveCount(0);
    // Once past the hidden Rent column, and once past Area.
    await page.getByRole("button", { name: "Move Size left" }).click();
    await page.getByRole("button", { name: "Move Size left" }).click();
    await expect(page.getByRole("columnheader").nth(2)).toHaveText("Size");
    // It is as far left as it goes, so its other button takes the keyboard.
    await expect(page.getByRole("button", { name: "Move Size right" })).toBeFocused();
    await page.getByRole("button", { name: "Back to the first layout" }).click();
    await expect(page.getByRole("columnheader", { name: "Rent" })).toHaveCount(1);
    await page.keyboard.press("Escape");

    const area = page.getByRole("columnheader", { name: "Area" });
    const widthOf = async () => (await area.boundingBox())?.width ?? 0;
    const before = await widthOf();
    await area.getByRole("button").press("Alt+ArrowRight");
    await expect.poll(widthOf).toBeCloseTo(before + 16, 0);
  });
});

test("on a phone, rows are short entries with the same filters", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openGroup(page, "table");
  await expect(page.locator("table.grid")).toBeHidden();
  await expect(page.locator(".entry")).toHaveCount(12);
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("combobox", { name: /^Area/ }).click();
  await page.getByRole("option", { name: /Chelsea/ }).click();
  await page.keyboard.press("Escape");
  const entries = page.locator(".entry");
  await expect(entries.first()).toContainText("Chelsea");
  await expect(entries.filter({ hasNotText: "Chelsea" })).toHaveCount(0);
});

test("on a phone, the panel for rents grows to show the suggestions whole", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openGroup(page, "table");
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("button", { name: /^Rent: / }).click();
  const panel = page.getByRole("dialog", { name: "Rent" });
  const lowest = panel.getByRole("combobox", { name: "From" });
  await lowest.click();
  await expect(panel.getByRole("listbox", { name: "From" })).toBeInViewport({ ratio: 1 });
  await panel.getByRole("option").first().click();
  await expect(lowest).not.toHaveValue("");
});
