import { describe, expect, it } from "vitest";
import { findBuildingsWithManagerContact } from "../../scripts/ingest/ingest_enrichment.mjs";

describe("findBuildingsWithManagerContact", () => {
  const policies = [
    { entity_name: "Rose Associates", aliases_json: '["Rose Property Mgmt"]', leasing_phone: "(212) 210-6666" },
    { entity_name: "Silent Homes", aliases_json: null, leasing_phone: null, leasing_email: null },
  ];
  const agent = (businessName) => [{ type: "Agent", businessName }];

  it("takes a building by its registered agent, however the name is spelled, or by its leasing page", () => {
    const portals = [
      { bbl: "3", firm_name: "Rose Associates, Inc." },
      { bbl: null, firm_name: "Rose Associates" },
    ];
    const buildings = [{ bbl: "1", contacts: agent("ROSE PROPERTY MANAGEMENT LLC") }, { bbl: "2" }];
    expect(findBuildingsWithManagerContact(policies, portals, buildings)).toEqual(["1", "3"]);
  });

  it("leaves out managers without a phone or email, and people who are not the agent", () => {
    const buildings = [
      { bbl: "1", contacts: agent("Silent Homes") },
      { bbl: "2", contacts: [{ type: "HeadOfficer", businessName: "Rose Associates" }] },
    ];
    expect(findBuildingsWithManagerContact(policies, [], buildings)).toEqual([]);
  });
});
