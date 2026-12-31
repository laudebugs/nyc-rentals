import { describe, expect, it } from "vitest";
import { SITE_URL } from "../../src/shared/site";
import type { ManagerDetailResponse } from "../../src/shared/types";
import { checksBeforeApplying } from "../../src/web/building/checks";
import { findRecipient } from "../../src/web/building/contact";
import { buildingTitle, describeBuilding, describeManager } from "../../src/web/seo/describe";
import { pageHead } from "../../src/web/seo/page-head";
import { withoutPrivateNames } from "../../src/web/seo/public-building";
import { buildingSchema } from "../../src/web/seo/structured-data";
import { AGENT, buildingDetail, HOME } from "./building-detail-fixture";

const named = (displayName: string, entityClass: string | null = null) => ({
  ...AGENT,
  entityId: `owner:${displayName}`,
  displayName,
  entityClass,
  contactSourceType: "none",
});

describe("the head of a page", () => {
  it("names one address for the page, whatever filters the visitor set", () => {
    const { meta, links } = pageHead({ title: "Terms", description: "What words mean.", path: "/terms" });
    expect(links).toEqual([{ rel: "canonical", href: `${SITE_URL}/terms` }]);
    expect(meta).toContainEqual({ title: "Terms — NYC Rentals" });
    expect(meta).toContainEqual({ name: "description", content: "What words mean." });
    expect(meta).not.toContainEqual({ name: "robots", content: "noindex" });
  });

  it("keeps a private page out of search results", () => {
    const { meta, links } = pageHead({ title: "Saved buildings", isHiddenFromSearch: true });
    expect(meta).toContainEqual({ name: "robots", content: "noindex" });
    expect(links).toEqual([]);
  });
});

describe("a building in search results", () => {
  it("says what sets the building apart", () => {
    const detail = buildingDetail({ listings: [HOME, { ...HOME, listingKey: "home-2", rent: 2900 }] });
    expect(buildingTitle(detail)).toBe("66 Pine Street, Manhattan");
    expect(describeBuilding(detail)).toMatch(/^650 homes, built in 2003\. 2 to rent from \$2,900\./);
  });

  it("names no rent when no listing states one", () => {
    const detail = buildingDetail({ listings: [{ ...HOME, rent: null }] });
    expect(describeBuilding(detail)).toContain("1 to rent.");
  });

  it("leaves out a place that is not known", () => {
    const { building } = buildingDetail();
    const data = buildingSchema(buildingDetail({ building: { ...building, latitude: null } }));
    expect(data.geo).toBeUndefined();
    expect(data.address).toMatchObject({ addressLocality: "New York", postalCode: "10038" });
  });
});

it("does not promise a rental without a broker from a manager that uses them", () => {
  const manager = { slug: "x", entityName: "X", leasingPhone: null, leasingEmail: null, leasingUrl: null };
  const describeWith = (directLeasing: boolean) =>
    describeManager({
      manager: { ...manager, directLeasing },
      total: 0,
      buildings: [],
    } as unknown as ManagerDetailResponse);
  expect(describeWith(true)).toContain("without a broker");
  expect(describeWith(false)).not.toContain("without a broker");
});

describe("the public page of a building", () => {
  it("leaves out every name that may be a private person's", () => {
    const { building } = buildingDetail();
    const page = withoutPrivateNames(
      buildingDetail({
        building: { ...building, ownerNameRaw: "DOE, JANE" },
        entities: [
          named("JANE DOE", "person"),
          named("JANE DOE AS CO-TRUSTEE"),
          named("THE JANE DOE 2019 PROPERTY T RUST"),
          named("ESTATE OF JANE DOE"),
          named("ARTICLE THIRD FUND U/W/O JANE DOE"),
          named("EXAMPLE REALTY CORP C/O J ANE DOE"),
        ],
        listings: [{ ...HOME, listerName: "Jane Doe (Example Realty)", listerContact: "917-555-0000" }],
      }),
    );
    expect(JSON.stringify(page)).not.toMatch(/doe|917-555/i);
  });

  it("still says who lists a home, without the name", () => {
    const byManager = { ...HOME, listerName: AGENT.displayName };
    const byBroker = { ...HOME, listerName: "Jane Doe", listerRole: "broker" };
    const page = withoutPrivateNames(buildingDetail({ entities: [AGENT], listings: [byManager, byBroker] }));
    expect(findRecipient(page, page.listings[0] ?? null)?.name).toBe("Rose Associates");
    expect(checksBeforeApplying(page).map(({ title }) => title)).toContain("A broker lists homes here");
    // The browser may run it a second time over the same answer.
    expect(withoutPrivateNames(page)).toEqual(page);
  });

  it("keeps the names of firms", () => {
    const firms = [
      AGENT,
      named("PONTE EQUITIES INC"),
      named("ROYAL REAL ESTATE OF NEW YORK, LLC"),
      named("SHEFFIELD CLUSTER DEVELOPMENT, L.P."),
      named("X", "other"),
    ];
    expect(withoutPrivateNames(buildingDetail({ entities: firms })).entities).toEqual(firms);
  });
});
