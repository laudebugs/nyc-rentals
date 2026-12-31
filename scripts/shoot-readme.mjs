#!/usr/bin/env node
// Retakes the pictures in the README from the live site, in light and dark: node scripts/shoot-readme.mjs
// It needs Google Chrome on this computer.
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
const MOST_PICTURES_AT_ONCE = 3;

/** Each picture shows one page, or several phones side by side. */
const PICTURES = {
  search: { device: DESKTOP, paths: ["/?at=40.7415,-73.9890,14.2"] },
  building: { device: DESKTOP, paths: ["/?at=40.7484,-73.9951,16&building=1007780018"] },
  affordable: { device: DESKTOP, paths: ["/affordable"] },
  managers: { device: DESKTOP, paths: ["/managers?view=split&manager=avalonbay-communities"] },
  phone: { device: PHONE, paths: ["/?at=40.7415,-73.9890,14.2", "/affordable", "/terms"] },
};

/** Returns the picture as base64 text, which can be passed on to a page in the browser. */
async function shoot(path, device, colorScheme) {
  const context = await browser.newContext({ ...device, colorScheme });
  const tab = await context.newPage();
  await tab.goto(SITE + path);
  await tab.waitForTimeout(MAP_SETTLES_MS);
  const png = await tab.screenshot();
  await context.close();
  return png.toString("base64");
}

/** Chrome itself makes the small WebP file, so no image library is needed. */
async function joinAsWebp(base64Pngs) {
  const tab = await browser.newPage();
  const dataUrl = await tab.evaluate(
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
    [base64Pngs, GAP_BETWEEN_PHONES],
  );
  await tab.close();
  return Buffer.from(dataUrl.split(",")[1], "base64");
}

const pictures = Object.entries(PICTURES).flatMap(([name, picture]) =>
  ["light", "dark"].map((theme) => ({ name, theme, ...picture })),
);
// One iterator for all the workers: each takes the next picture, so none is taken twice.
const queue = pictures.values();

async function takePictures() {
  for (const { name, theme, device, paths } of queue) {
    const base64Pngs = await Promise.all(paths.map((path) => shoot(path, device, theme)));
    await writeFile(`${FOLDER}${name}-${theme}.webp`, await joinAsWebp(base64Pngs));
    console.log(`${name}-${theme}.webp`);
  }
}

const browser = await chromium.launch({ channel: "chrome" });
await Promise.all(Array.from({ length: MOST_PICTURES_AT_ONCE }, takePictures));
await browser.close();
