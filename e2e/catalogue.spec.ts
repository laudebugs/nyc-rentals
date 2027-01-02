import { expect, test } from "@playwright/test";
import { brokenMarkup, faintTexts, openGroup, sidewaysScroll, smallTargets, zoomingFields } from "./page-checks";

// Keep in step with CATALOGUE_GROUPS in src/catalogue/groups.ts.
const GROUPS = [
  "foundations",
  "actions",
  "fields",
  "records",
  "feedback",
  "renting",
  "maps",
  "pages",
  "editor",
  "table",
];
const THEMES = ["light", "dark", "light.more", "dark.more"];

for (const group of GROUPS) {
  test(`${group}: markup, sideways scroll, and contrast in four themes`, async ({
    page,
    context,
    baseURL,
  }, testInfo) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });

    await openGroup(page, group);
    expect(await brokenMarkup(page)).toEqual([]);
    expect(await sidewaysScroll(page)).toBe(0);

    for (const theme of THEMES) {
      await context.addCookies([{ name: "theme", value: theme, url: baseURL }]);
      await openGroup(page, group);
      expect(await faintTexts(page), `faint text in ${theme}`).toEqual([]);
      await testInfo.attach(`${group}-${theme}`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    }
    expect(problems).toEqual([]);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  for (const group of GROUPS) {
    test(`${group}: fits 360 px, every control is 44 px, and no field zooms in`, async ({ page }, testInfo) => {
      await openGroup(page, group);
      expect(await sidewaysScroll(page)).toBe(0);
      expect(await smallTargets(page)).toEqual([]);
      expect(await zoomingFields(page)).toEqual([]);
      await testInfo.attach(`${group}-phone`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
    });
  }
});

test("the tab icon, the home-screen icon and every icon in the manifest load", async ({ page, request }) => {
  await page.goto("/components");
  const addressOf = (rel: string) => page.locator(`link[rel="${rel}"]`).getAttribute("href");
  const manifestAddress = (await addressOf("manifest")) ?? "";
  const manifest: { icons: { src: string }[] } = await (await request.get(manifestAddress)).json();
  expect(manifest.icons).not.toEqual([]);
  const addresses = [
    await addressOf("icon"),
    await addressOf("apple-touch-icon"),
    ...manifest.icons.map(({ src }) => src),
  ];
  for (const address of addresses) {
    const response = await request.get(address ?? "");
    expect(response.headers()["content-type"], address ?? "missing").toMatch(/^image\//);
  }
});
