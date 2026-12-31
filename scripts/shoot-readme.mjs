#!/usr/bin/env node
// Retakes the pictures in the README from the live site, in light and dark: node scripts/shoot-readme.mjs
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const SITE = "https://nyc-rentals.laudebugs.me";
const FOLDER = fileURLToPath(new URL("../docs/images/", import.meta.url));
const DESKTOP = { viewport: { width: 1360, height: 850 }, deviceScaleFactor: 2 };
const PHONE = { viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const GAP_BETWEEN_PHONES = 60;
/** The map draws its streets, stops and homes after the page itself has loaded. */
const MAP_SETTLES_MS = 6000;
const MOST_AT_ONCE = 3;

/** Each picture shows one page, or several phones side by side. */
const PICTURES = {
  search: { device: DESKTOP, pages: ["/?at=40.7415,-73.9890,14.2"] },
  building: { device: DESKTOP, pages: ["/?at=40.7484,-73.9951,16&building=1007780018"] },
  affordable: { device: DESKTOP, pages: ["/affordable"] },
  managers: { device: DESKTOP, pages: ["/managers?view=split&manager=avalonbay-communities"] },
  phone: { device: PHONE, pages: ["/?at=40.7415,-73.9890,14.2", "/affordable", "/terms"] },
};

const browser = await chromium.launch({ channel: "chrome" });

async function shoot(page, device, colorScheme) {
  const context = await browser.newContext({ ...device, colorScheme });
  const tab = await context.newPage();
  await tab.goto(SITE + page);
  await tab.waitForTimeout(MAP_SETTLES_MS);
  const png = await tab.screenshot();
  await context.close();
  return png.toString("base64");
}

/** Chrome itself makes the small WebP file, so no image library is needed. */
async function joinAsWebp(pngs) {
  const tab = await browser.newPage();
  const url = await tab.evaluate(
    async ([sources, gap]) => {
      const load = async (source) => createImageBitmap(await (await fetch(`data:image/png;base64,${source}`)).blob());
      const images = await Promise.all(sources.map(load));
      const canvas = document.createElement("canvas");
      canvas.width = images.reduce((width, image) => width + image.width, gap * (images.length - 1));
      canvas.height = images[0].height;
      let left = 0;
      for (const image of images) {
        canvas.getContext("2d").drawImage(image, left, 0);
        left += image.width + gap;
      }
      return canvas.toDataURL("image/webp", 0.85);
    },
    [pngs, GAP_BETWEEN_PHONES],
  );
  await tab.close();
  return Buffer.from(url.split(",")[1], "base64");
}

const jobs = Object.entries(PICTURES)
  .flatMap(([name, picture]) => ["light", "dark"].map((theme) => ({ name, theme, ...picture })))
  .values();
async function takeInTurn() {
  // The workers share one queue, so each picture is taken once.
  for (const { name, theme, device, pages } of jobs) {
    const pngs = await Promise.all(pages.map((page) => shoot(page, device, theme)));
    await writeFile(`${FOLDER}${name}-${theme}.webp`, await joinAsWebp(pngs));
    console.log(`${name}-${theme}.webp`);
  }
}
await Promise.all(Array.from({ length: MOST_AT_ONCE }, takeInTurn));
await browser.close();
