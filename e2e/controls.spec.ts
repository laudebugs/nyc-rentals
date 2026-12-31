import { expect, test } from "@playwright/test";
import { openGroup } from "./page-checks";

test("a select works by keyboard and gives the focus back", async ({ page }) => {
  await openGroup(page, "fields");
  const order = page.getByRole("combobox", { name: /^Order/ });
  await order.focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Newest first" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("m");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "auto");
  await page.keyboard.press("o");
  await page.keyboard.press("Enter");
  await expect(order).toHaveText("Opens soonest");
  await expect(order).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(order).toBeFocused();
});

test("a list of several stays open while the person picks", async ({ page }) => {
  await openGroup(page, "fields");
  await page.getByRole("combobox", { name: /^Areas/ }).click();
  await page.getByRole("option", { name: /Battery Park City/ }).click();
  await page.getByRole("option", { name: /Chelsea/ }).click();
  await expect(page.getByRole("option", { selected: true })).toHaveCount(2);
  await page.getByRole("heading", { name: "FilterTokens" }).click();
  await expect(page.getByRole("listbox")).toBeHidden();
  await page.getByRole("button", { name: "Remove Midtown West" }).click();
  await expect(page.getByRole("button", { name: "Remove Battery Park City" })).toBeFocused();
});

test("search, calendar and rent read what a person enters", async ({ page }) => {
  await openGroup(page, "fields");
  const search = page.getByRole("combobox", { name: "Find a place" });
  await search.fill("2");
  await search.press("Enter");
  await expect(search).toHaveValue("2");
  await search.fill("250 w");
  await search.press("Enter");
  await expect(search).toHaveValue(/^250 W/);
  await search.fill("zzzz");
  await expect(page.getByText("Nothing found. Try a street name.")).toBeVisible();

  await page.getByRole("button", { name: /Move in on 1 February 2027/ }).click();
  await page.getByRole("button", { name: "1 February 2027", exact: true }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("button", { name: "25 January 2027" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Move in on 25 January 2027/ })).toBeFocused();

  const rent = page.getByLabel("Rent up to");
  await rent.fill("lots");
  await rent.blur();
  await expect(page.getByText("Write a monthly rent, like 3500 or 3.5k.")).toBeVisible();
  await rent.fill("3.5k");
  await rent.blur();
  await expect(rent).toHaveValue("$3,500");
});

test("menus and dialogs close by keyboard and give the focus back", async ({ page }) => {
  await openGroup(page, "actions");
  const more = page.getByRole("button", { name: "More for this home" });
  await more.click();
  await expect(page.getByRole("menuitem", { name: /Ask about it/ })).toBeFocused();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Removed", { exact: true })).toBeVisible();
  await expect(more).toBeFocused();

  const save = page.getByRole("button", { name: "Saved in 1" });
  await save.click();
  await page.getByLabel("Name of a new list").fill("near WORK");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("checkbox", { name: "Near work" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Saved in 2" })).toBeFocused();

  await openGroup(page, "feedback");
  const remove = page.getByRole("button", { name: "Delete the list" });
  await remove.click();
  await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(remove).toBeFocused();
});

test("the theme changes at once and is there in the next first paint", async ({ page }) => {
  await openGroup(page, "foundations");
  await page.getByRole("button", { name: "Dark" }).first().click();
  await page.getByRole("button", { name: "More contrast" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // This request carries the cookie that the page has just saved.
  const reply = await page.request.get("/components");
  expect(await reply.text()).toMatch(/<html[^>]*data-theme="dark"[^>]*data-contrast="more"/);
  await page.keyboard.press("m");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "auto");
});

test("every button and link gets the same focus frame, with the same gap", async ({ page }) => {
  await openGroup(page, "actions");
  await page.locator("main").getByRole("button").first().focus();
  const frames: string[] = [];
  for (let stop = 0; stop < 30; stop += 1) {
    await page.keyboard.press("Tab");
    const frame = await page.evaluate(() => {
      const { activeElement } = document;
      if (!activeElement?.closest("main")) return null;
      const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(activeElement);
      return `${outlineStyle} ${outlineWidth} ${outlineOffset}`;
    });
    if (frame) frames.push(frame);
  }
  expect(frames.length).toBeGreaterThan(20);
  expect(new Set(frames)).toEqual(new Set(["solid 2px 2px"]));
});

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });
  test("a select is the browser's own", async ({ page }) => {
    await page.goto("/components?group=fields");
    await page.locator("select[name=order]").selectOption("low");
    await expect(page.locator("select[name=order]")).toHaveValue("low");
  });
});
