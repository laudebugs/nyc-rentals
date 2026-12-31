import { expect, type Locator, type Page, test } from "@playwright/test";
import type { AdminOverviewResponse, IngestionPipelineItem } from "../src/shared/types";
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
};

async function runFirstPipeline(page: Page) {
  await page.route("**/api/admin/overview", (route) => route.fulfill({ json: OVERVIEW }));
  await page.route("**/api/admin/pipelines/*/run", (route) =>
    route.fulfill({ json: { run: { status: "succeeded", recordsUpserted: 172_630 } } }),
  );
  await page.goto("/admin");
  await page.getByRole("button", { name: `Run now ${FIRST_NAME}` }).click();
}

for (const [device, viewport] of Object.entries({
  desktop: { width: 1280, height: 720 },
  phone: { width: 360, height: 740 },
})) {
  test(`a toast shows on the screen without scrolling, on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await runFirstPipeline(page);
    const toast = page.getByRole("status").filter({ hasText: `${FIRST_NAME} synced 172,630 records.` });
    await expect(toast).toBeInViewport({ ratio: 1 });
    const close = toast.getByRole("button", { name: "Close" });
    await close.hover();
    await expect(close.getByText("Close")).toBeInViewport({ ratio: 1 });
    if (device === "phone") {
      const bar = await page.getByRole("navigation", { name: "Main pages, at the bottom" }).boundingBox();
      const box = await toast.boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0), "the toast covers the bar of pages").toBeLessThanOrEqual(bar?.y ?? 0);
    }
    await close.click();
    await expect(toast).toBeHidden();
  });
}

test("the buttons on a toast and on the bar for chosen rows stay readable under the mouse", async ({ page }) => {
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

  await openGroup(page, "table");
  await page.getByRole("checkbox", { name: /250 W/ }).first().click();
  for (const name of ["Compare", "Choose none"]) {
    await page.getByRole("button", { name, exact: true }).hover();
    expect(await faintTexts(page), name).toEqual([]);
  }
});
