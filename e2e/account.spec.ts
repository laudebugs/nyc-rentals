import { expect, type Page, test } from "@playwright/test";
import type { AccountDetails, AccountResponse, AlertItem } from "../src/shared/account-types";
import type { SavedEntry } from "../src/shared/saved-buildings";
import { stubMap } from "./map-stub";
import { brokenMarkup, faintTexts, sidewaysScroll, smallTargets, zoomingFields } from "./page-checks";

// The smallest phone. Large targets and fields come with a touch screen.
test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

const ALERT: AlertItem = {
  alertId: "alert-1",
  kind: "search",
  name: "1 bed in Brooklyn, up to $3,000",
  query: "borough=Brooklyn",
  page: "/?borough=Brooklyn",
  tellsDrops: true,
  isOn: true,
  newCount: 2,
  dropCount: 1,
  matchCount: 31,
  lastNewsOn: "2027-01-02",
};
const ACCOUNT: AccountDetails = {
  userId: "maya",
  name: "Maya Ortiz",
  email: "maya@example.org",
  frequency: "daily",
  areEmailsStopped: false,
  alerts: [ALERT],
  devices: [
    { deviceId: "phone", name: "iPhone, Safari", isThisOne: true, lastUsedOn: "2027-01-02" },
    { deviceId: "mac", name: "Mac, Chrome", isThisOne: false, lastUsedOn: "2027-01-01" },
  ],
};
const FROM_THE_OTHER_DEVICE: SavedEntry = {
  bbl: "1000410001",
  changedAt: 1,
  building: {
    bbl: "1000410001",
    address: "66 PINE STREET",
    borough: "Manhattan",
    moveIn: null,
    outreach: "Interested",
    note: "Ask about the roof",
    isCompared: false,
    comparedListingKey: null,
  },
};

/** Plays the account server for a person who is signed in, and keeps the changes that the page asks for. */
async function signedIn(page: Page) {
  const changes: string[] = [];
  const account = { ...ACCOUNT };
  const answer = (): AccountResponse => ({ state: "signed-in", canEmail: true, account });
  await page.route("**/api/account", (route) => route.fulfill({ json: answer() }));
  await page.route("**/api/account/alerts/*", (route) => {
    const body = route.request().postDataJSON() as { isOn?: boolean; isRemoved?: boolean };
    changes.push(JSON.stringify(body));
    if (body.isRemoved !== undefined) account.alerts = body.isRemoved ? [] : [ALERT];
    if (body.isOn !== undefined) account.alerts = [{ ...ALERT, isOn: body.isOn }];
    return route.fulfill({ json: answer() });
  });
  await page.route("**/api/account/saved", (route) => route.fulfill({ json: { entries: [FROM_THE_OTHER_DEVICE] } }));
  return changes;
}

test("the account page works on a phone, and a removed alert comes back", async ({ page }) => {
  const changes = await signedIn(page);
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "1 alert is on" })).toBeVisible();
  await expect(page.getByText("2 new and 1 lower rent this week. 31 match now")).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await expect.poll(() => faintTexts(page)).toEqual([]);
  }
  expect(await sidewaysScroll(page)).toBe(0);
  expect(await smallTargets(page)).toEqual([]);
  expect(await brokenMarkup(page)).toEqual([]);

  await page.getByRole("button", { name: `Remove ${ALERT.name}` }).click();
  await expect(page.getByRole("heading", { name: "No alerts yet" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("switch", { name: `Alert: ${ALERT.name}` }).press("Space");
  await expect(page.getByText("Off. It finds nothing until you turn it on.")).toBeVisible();
  expect(changes).toEqual(['{"isRemoved":true}', '{"isRemoved":false}', '{"isOn":false}']);
});

test("a building saved on another device shows on the Saved page with its note", async ({ page }) => {
  await signedIn(page);
  await page.goto("/saved");
  await expect(page.getByRole("heading", { name: "1 saved building" })).toBeVisible();
  await expect(page.getByText("Kept in your account")).toBeVisible();
  await expect(page.getByText("Ask about the roof")).toBeVisible();
});

test("a stranger who wants an alert signs in, and comes back to it", async ({ page }) => {
  await stubMap(page);
  let state: AccountResponse = { state: "signed-out" };
  const made: unknown[] = [];
  await page.route("**/api/affordable?*", (route) => route.fulfill({ json: { total: 0, opportunities: [] } }));
  await page.route("**/api/account", (route) => route.fulfill({ json: state }));
  await page.route("**/api/account/saved", (route) => route.fulfill({ json: { entries: [] } }));
  await page.route("**/api/account/preview?*", (route) => route.fulfill({ json: { matchCount: 3, isTooWide: false } }));
  await page.route("**/api/account/alerts", (route) => {
    made.push(route.request().postDataJSON());
    return route.fulfill({ json: state });
  });
  // Stands in for Google, which sends the person back to the account page.
  await page.route("**/api/auth/sign-in/social", (route) => {
    state = { state: "signed-in", canEmail: true, account: ACCOUNT };
    return route.fulfill({ json: { url: "/account" } });
  });
  await page.goto("/affordable?household=2&income=70000");
  await page.getByRole("button", { name: "Email me new homes" }).click();
  await expect(page.getByText("3 buildings match now.")).toBeVisible();
  await page.getByRole("button", { name: "Continue with Google" }).click();

  const sheet = page.getByRole("dialog", { name: "Email me new homes" });
  await expect(sheet.getByRole("textbox", { name: "Name" })).toHaveValue(
    "Affordable homes for 2 people who earn $70,000",
  );
  expect(await zoomingFields(page)).toEqual([]);
  await sheet.getByRole("button", { name: "Turn on the alert" }).click();
  await expect(page.getByRole("dialog", { name: "The alert is on" })).toBeVisible();
  expect(made).toMatchObject([
    { kind: "affordable", query: "household=2&income=70000", page: "/affordable?household=2&income=70000" },
  ]);
});
