import { expect, type Page, test } from "@playwright/test";
import type { ApplicationPolicyItem, ManagerDetailResponse, ManagerSummary } from "../src/shared/types";
import { stubMap } from "./map-stub";
import { brokenMarkup, faintTexts, sidewaysScroll, smallTargets } from "./page-checks";

function policyOf(entityName: string): ApplicationPolicyItem {
  return {
    slug: entityName.toLowerCase().replaceAll(" ", "-"),
    entityName,
    directLeasing: true,
    leasingPhone: "2125550100",
    leasingEmail: null,
    leasingUrl: "https://example.com",
    accessibilityUrl: null,
    incomeMultiple: `${entityName} asks for 40 times the rent`,
    guarantorPolicy: null,
    applicationFee: "$20",
    petPolicy: null,
    requiredDocs: ["Photo ID"],
    sourceUrl: "https://example.com",
    policySourceUrl: null,
  };
}

const MANAGERS: ManagerSummary[] = [
  {
    ...policyOf("Many Small"),
    portalCount: 0,
    buildingsCount: 10,
    boroughs: [
      { borough: "Bronx", buildings: 9, homes: 90 },
      { borough: "Queens", buildings: 1, homes: 5 },
    ],
  },
  {
    ...policyOf("Few Large"),
    portalCount: 0,
    buildingsCount: 2,
    boroughs: [{ borough: "Queens", buildings: 2, homes: 800 }],
  },
];

async function openTable(page: Page) {
  await stubMap(page);
  await page.route("**/api/managers", (route) => route.fulfill({ json: { total: 2, managers: MANAGERS } }));
  await page.route("**/api/managers/*", (route) => {
    const slug = new URL(route.request().url()).pathname.split("/").at(-1);
    const {
      portalCount: _portals,
      buildingsCount,
      boroughs,
      ...manager
    } = MANAGERS.find((one) => one.slug === slug) ?? (MANAGERS[0] as ManagerSummary);
    const detail: ManagerDetailResponse = {
      manager,
      total: buildingsCount,
      buildings: boroughs.map(({ borough, homes }, index) => ({
        bbl: `${slug}-${index}`,
        borough,
        address: `${index + 1} ${borough} STREET`,
        latitude: 40.7 + index / 100,
        longitude: -73.9,
        unitsRes: homes,
        portalUrl: null,
      })),
    };
    return route.fulfill({ json: detail });
  });
  await page.goto("/managers");
  await page.getByRole("button", { name: "Table and map" }).click();
}

const namesOf = (page: Page) => page.getByRole("table", { name: "Managers" }).locator("tbody button").allTextContents();

test("the table sorts and filters by borough, and the preview follows", async ({ page }) => {
  await openTable(page);
  await expect(page.getByText("Many Small asks for")).toBeVisible();
  expect(await namesOf(page)).toEqual(["Many Small", "Few Large"]);
  await page.getByRole("button", { name: "Homes" }).click();
  await expect(page.getByRole("columnheader", { name: "Homes" })).toHaveAttribute("aria-sort", "descending");
  expect(await namesOf(page)).toEqual(["Few Large", "Many Small"]);

  // A press on a count counts too: the button of the row lies over it, so the press goes by place.
  const count = await page.getByRole("cell", { name: "95", exact: true }).boundingBox();
  if (!count) throw new Error("The count of homes is not on the page");
  await page.mouse.click(count.x + count.width / 2, count.y + count.height / 2);
  await expect(page.getByRole("link", { name: "1 Bronx Street" })).toBeVisible();
  await page.getByRole("combobox", { name: "Borough" }).click();
  await page.getByRole("option", { name: /Queens/ }).click();
  await expect(page.getByRole("heading", { name: "Their buildings in Queens" })).toBeVisible();
  await expect(page.getByRole("link", { name: "1 Bronx Street" })).toBeHidden();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Many Small" })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("the preview takes the place of the table, and Back returns to it", async ({ page }) => {
    await openTable(page);
    const table = page.getByRole("table", { name: "Managers" });
    await page.getByRole("button", { name: "Few Large" }).click();
    await expect(page.getByText("Few Large asks for")).toBeVisible();
    await expect(table).toBeHidden();
    await expect(page.getByRole("heading", { name: "Few Large" })).toBeFocused();
    expect(await sidewaysScroll(page)).toBe(0);
    expect(await faintTexts(page)).toEqual([]);
    // A pin on the map is small on purpose, and the list holds the same building.
    expect((await smallTargets(page)).filter((target) => !target.endsWith("1 Queens STREET"))).toEqual([]);
    expect(await brokenMarkup(page)).toEqual([]);
    await page.goBack();
    await expect(table).toBeVisible();
    await expect(page.getByRole("button", { name: "Few Large" })).toBeFocused();
    await expect(page.getByText("Few Large asks for")).toBeHidden();
    expect(await smallTargets(page)).toEqual([]);
  });
});

test("a visitor who asks too often is told to wait, and then gets the list", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/managers", (route) => {
    asked += 1;
    if (asked === 1) return route.fulfill({ status: 429, headers: { "retry-after": "3" }, json: { error: "Busy" } });
    return route.fulfill({ json: { total: 2, managers: MANAGERS } });
  });
  await page.goto("/managers");
  const notice = page.getByRole("status").filter({ hasText: "The rest loads within a minute" });
  await expect(notice).toBeVisible();
  await expect(page.getByText(MANAGERS[0]?.entityName ?? "").first()).toBeVisible();
  await expect(notice).toBeHidden();
});
