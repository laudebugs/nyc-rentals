import { expect, type Locator, type Page, test } from "@playwright/test";
import type { AdminOverviewResponse, IngestionPipelineItem, IngestionRunItem } from "../src/shared/types";
import { faintTexts, openGroup } from "./page-checks";

// Long enough to need two lines on a phone.
const FIRST_NAME = "HPD Violations & Heat Complaints";
const PIPELINES = Array.from(
  { length: 12 },
  (_, index): IngestionPipelineItem => ({
    pipelineId: `pipeline-${index}`,
    name: index === 0 ? FIRST_NAME : `Pipeline ${index}`,
    description: "A sample pipeline",
    cadence: "daily",
    cadenceHours: 24,
    enabled: true,
    sourceUrl: "https://example.com/data.json",
    lastRunId: null,
    lastStatus: null,
    lastRunAt: null,
    lastSuccessAt: null,
    nextDueAt: null,
  }),
);
const OVERVIEW: AdminOverviewResponse = {
  operator: { email: "owner@example.com", authMode: "local-dev" },
  summary: {
    totalPipelines: PIPELINES.length,
    enabledPipelines: PIPELINES.length,
    failingPipelines: 0,
    neverRunPipelines: PIPELINES.length,
    totalSourceRecords: 0,
  },
  pipelines: PIPELINES,
  recentRuns: [],
  sources: [],
  accounts: null,
};

async function runFirstPipeline(page: Page, run: Partial<IngestionRunItem>) {
  await page.route("**/api/admin/overview", (route) => route.fulfill({ json: OVERVIEW }));
  await page.route("**/api/admin/pipelines/*/run", (route) => route.fulfill({ json: { run } }));
  await page.goto("/admin");
  await page.getByRole("button", { name: `Run now ${FIRST_NAME}` }).click();
  return page.getByRole("status").filter({ hasText: FIRST_NAME });
}

const edgesOf = (locator: Locator) =>
  locator.evaluate((element) => {
    const { top, right, bottom, width, height } = element.getBoundingClientRect();
    return { top, right, bottom, width, height };
  });

test("a toast shows on the screen without scrolling, clear of the bar of pages", async ({ page }) => {
  const toast = await runFirstPipeline(page, { status: "succeeded", recordsUpserted: 172_630 });
  await expect(toast).toContainText("synced 172,630 records.");
  const close = toast.getByRole("button", { name: "Close" });
  const pageBar = page.getByRole("navigation", { name: "Main pages, at the bottom" });
  for (const [width, height] of [
    [1280, 720],
    [768, 1024],
    [360, 740],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(toast).toBeInViewport({ ratio: 1 });
    await close.hover();
    await expect(close.getByText("Close")).toBeInViewport({ ratio: 1 });
    if (width === 1280) await expect(pageBar).toBeHidden();
    else expect((await edgesOf(toast)).bottom, `at ${width} px`).toBeLessThanOrEqual((await edgesOf(pageBar)).top);
  }
  await close.click();
  await expect(toast).toBeHidden();
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } });

  test("a long error keeps the toast and a full-size Close button on the screen", async ({ page }) => {
    const errorMessage = `https://example.com/${"long-address".repeat(8)} ${"The city sent an error. ".repeat(80)}`;
    const toast = await runFirstPipeline(page, { status: "failed", errorMessage });
    await expect(toast).toBeInViewport({ ratio: 1 });
    const close = await edgesOf(toast.getByRole("button", { name: "Close" }));
    expect(close.width).toBeGreaterThanOrEqual(44);
    expect(close.height).toBeGreaterThanOrEqual(44);
    expect(close.right).toBeLessThanOrEqual((await edgesOf(toast)).right);
  });
});

test("the buttons on a toast and on the bar for chosen rows stay readable under the mouse, and a dialog's when pressed", async ({
  page,
}) => {
  // Without this, the color is read while it is still changing.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openGroup(page, "feedback");
  const backgroundOf = (button: Locator) => button.evaluate((element) => getComputedStyle(element).backgroundColor);
  const undo = page.getByRole("button", { name: "Undo" });
  await undo.hover();
  expect(await faintTexts(page)).toEqual([]);
  const readableBackground = await backgroundOf(undo);
  // Close has only an icon, in the same color as the word Undo, and faintTexts reads only words.
  const close = page.locator(".toast").getByRole("button", { name: "Close" });
  await close.hover();
  expect(await backgroundOf(close)).toBe(readableBackground);

  await page.getByRole("button", { name: "Delete the list" }).click();
  await page.getByRole("alertdialog").getByRole("button").last().hover();
  await page.mouse.down();
  expect(await faintTexts(page), "pressed").toEqual([]);
  await page.mouse.up();

  await openGroup(page, "table");
  await page.getByRole("checkbox", { name: /250 W/ }).first().click();
  for (const name of ["Compare", "Choose none"]) {
    await page.getByRole("button", { name, exact: true }).hover();
    expect(await faintTexts(page), name).toEqual([]);
  }
});
