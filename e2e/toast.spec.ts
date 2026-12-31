import { expect, type Page, test } from "@playwright/test";
import type { AdminOverviewResponse, IngestionPipelineItem } from "../src/shared/types";
import { faintTexts, openGroup } from "./page-checks";

const PIPELINES = Array.from(
  { length: 12 },
  (_, index): IngestionPipelineItem => ({
    pipelineId: `pipeline-${index}`,
    name: `Pipeline ${index}`,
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
  await page.getByRole("button", { name: "Run now Pipeline 0", exact: true }).click();
}

for (const [device, viewport] of Object.entries({
  desktop: { width: 1280, height: 720 },
  phone: { width: 360, height: 740 },
})) {
  test(`a toast shows on the screen without scrolling, on a ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await runFirstPipeline(page);
    const toast = page.getByRole("status").filter({ hasText: "Pipeline 0 synced 172,630 records." });
    await expect(toast).toBeInViewport({ ratio: 1 });
    const close = toast.getByRole("button", { name: "Close" });
    await close.focus();
    await expect(close.getByText("Close")).toBeInViewport({ ratio: 1 });
    // On a phone the bar of pages is at the bottom, and the toast must not cover it.
    const bar = await page.getByRole("navigation", { name: "Main pages, at the bottom" }).boundingBox();
    const box = await toast.boundingBox();
    if (bar && box && bar.y < viewport.height) expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    await close.click();
    await expect(toast).toBeHidden();
  });
}

test("the buttons on a dark bar stay readable under the mouse", async ({ page }) => {
  // Without this, the color is read while it is still changing.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openGroup(page, "feedback");
  await page.getByRole("button", { name: "Undo" }).hover();
  expect(await faintTexts(page)).toEqual([]);

  await openGroup(page, "table");
  await page.getByRole("checkbox", { name: /250 W/ }).first().click();
  for (const name of ["Compare", "Choose none"]) {
    await page.getByRole("button", { name, exact: true }).hover();
    expect(await faintTexts(page), name).toEqual([]);
  }
});
