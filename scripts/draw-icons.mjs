// Draws the home-screen icons in public/ from the shapes in the logo component. Run it after the logo changes:
//   node scripts/draw-icons.mjs
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const source = readFileSync("src/components/Logo.tsx", "utf8");
const [darkWindows, litWindow] = [...source.matchAll(/"(M[^"]+z)"/g)].map((match) => match[1]);
if (!darkWindows || !litWindow) throw new Error("src/components/Logo.tsx no longer holds the two window paths");

// An icon has no theme, so it takes the light values of --paper, --ink and --accent in src/styles/tokens.css.
const PAPER = "#efeee9";
const INK = "#111111";
const ACCENT = "#c93f0a";

/** `logoShare` is how much of the icon's width the logo takes. A maskable icon may lose its outer tenth on each side. */
const ICONS = [
  { file: "apple-touch-icon.png", size: 180, logoShare: 0.55 },
  { file: "icon-192.png", size: 192, logoShare: 0.55 },
  { file: "icon-512.png", size: 512, logoShare: 0.55 },
  { file: "icon-maskable-512.png", size: 512, logoShare: 0.46 },
];

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
for (const { file, size, logoShare } of ICONS) {
  // A multiple of 22 keeps the edges of the windows on whole pixels.
  const logoSize = Math.round((size * logoShare) / 22) * 22;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:${PAPER}">
    <svg width="${logoSize}" height="${logoSize}" viewBox="0 0 44 44"><path fill="${INK}" d="${darkWindows}"/><path fill="${ACCENT}" d="${litWindow}"/></svg>`);
  await page.screenshot({ path: `public/${file}` });
}
await browser.close();
