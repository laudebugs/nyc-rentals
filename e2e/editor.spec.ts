import { expect, type Page, test } from "@playwright/test";
import { openGroup } from "./page-checks";

const letterOf = (page: Page) => page.getByRole("textbox", { name: "Letter to the manager" });
const approveOf = (page: Page) => page.getByRole("button", { name: "Approve the letter" });

test.beforeEach(async ({ page }) => {
  await openGroup(page, "editor");
  await expect(letterOf(page)).toBeVisible();
});

test("a letter can be approved only once every fact is filled in", async ({ page }) => {
  await expect(approveOf(page)).toBeDisabled();
  await page.getByRole("button", { name: "1 fact to fill in" }).click();
  const field = page.getByRole("textbox", { name: "Viewing time" });
  await expect(field).toBeFocused();
  await field.fill("Saturday at noon");
  await field.press("Enter");
  await expect(letterOf(page)).toContainText("Can I see it at Saturday at noon?");
  await approveOf(page).click();
  await expect(page.getByText(/^Approved, with \d+ characters\.$/)).toBeVisible();
});

test("Undo brings a deleted letter back with today's facts, not the old ones", async ({ page }) => {
  const letter = letterOf(page);
  await letter.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.getByRole("combobox", { name: /^Facts/ }).click();
  await page.getByRole("option", { name: /^Rent/ }).click();
  await letter.locator("[data-fact=rent]").click();
  const field = page.getByRole("textbox", { name: "Rent", exact: true });
  await field.fill("$4,400 a month");
  await field.press("Enter");
  await expect(letter).toHaveText(/^\$4,400 a month/);
  await expect(letter).toBeFocused();
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+z");
    await expect(letter).toContainText("I saw your listing", { timeout: 100 });
  }).toPass();
  await expect(letter).toContainText("at $4,400 a month.");
});

test("styles and links work from the toolbar and the keyboard", async ({ page }) => {
  const letter = letterOf(page);
  await letter.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Hello there ");
  await page.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("strong");
  await expect(letter.locator("strong")).toHaveText("strong");
  await page.keyboard.press("ControlOrMeta+k");
  const address = page.getByLabel("Web, email or phone link");
  await address.fill("javascript:alert(1)");
  await address.press("Enter");
  await expect(page.getByText("That address does not work. Try one like example.com.")).toBeVisible();
  await address.fill("example.com");
  await address.press("Enter");
  await expect(letter.locator("a")).toHaveAttribute("href", "https://example.com");
  await page.getByRole("switch", { name: "Show as plain text" }).check();
  await expect(page.getByRole("region", { name: "Plain text" })).toContainText("Hello there strong");
});

test("a letter that is too long is kept and cannot be approved", async ({ page }) => {
  await letterOf(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("word ".repeat(260));
  await expect(page.getByText("Too long for their form")).toBeVisible();
  await expect(approveOf(page)).toBeDisabled();
});
