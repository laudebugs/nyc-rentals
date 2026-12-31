import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AdminOverviewResponse, IngestionPipelineItem, IngestionRunItem } from "../../src/shared/types";
import { verifyAdminAccess } from "../../src/worker/admin/access";
import { type AdminRouteEnv, handleAdminRoute } from "../../src/worker/api/admin";
import { runDuePipelines, runPipelineById } from "../../src/worker/ingest/runner";
import { createPdf } from "./create-pdf";
import { type CityRow, createFakeCityFetch } from "./fake-city-data";
import { matchOperatorFixtureResponse } from "./operator-fixtures";
import { createMigratedDb, createSqliteD1Adapter } from "./sqlite-d1";
import { matchTelegramAndHpdListFixture } from "./telegram-fixtures";

function createDbWithOneBuilding(): DatabaseSync {
  const db = createMigratedDb();
  db.exec(`
    INSERT INTO buildings (
      bbl, bin, borough, address, zipcode, latitude, longitude, lat_bucket, lon_bucket,
      bldg_class, building_category, units_res, units_total, num_floors, year_built,
      is_condo, rgb_stabilized, owner_tier, agent_tier, observed_listing_count,
      active_listing_count, forward_dated_count, has_direct_contact, retrieved_on, hpd_building_id
    ) VALUES (
      '1010007501', '1000001', 'Manhattan', '500 W 45TH ST', '10036', 40.7615, -73.9935, 4076, -7400,
      'R4', 'elevator', 240, 245, 28, 2018, 1, 1, 'large', 'institutional', 2, 2, 1, 1, '2026-12-31', '77001'
    );
  `);
  return db;
}

function toBase64Url(input: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function signJwt(
  privateKey: CryptoKey,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): Promise<string> {
  const encodedHeader = toBase64Url(JSON.stringify(header));
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(signingInput));
  return `${signingInput}.${toBase64Url(sig)}`;
}

describe("Cloudflare Access JWT verification", () => {
  it("allows localhost fallback when Access env vars are unset and fails closed on public hosts", async () => {
    const localRes = await verifyAdminAccess(new Request("http://localhost:3000/api/admin/overview"), {});
    expect(localRes).toEqual({ ok: true, email: "local-dev@localhost", authMode: "local-dev" });

    const prodRes = await verifyAdminAccess(new Request("https://nyc-rentals.laudebugs.me/api/admin/overview"), {});
    expect(prodRes.ok).toBe(false);
    if (!prodRes.ok) expect(prodRes.status).toBe(401);
  });

  it("verifies RS256 Access JWTs against JWKS and rejects missing, wrong-aud, wrong-iss, future-nbf, expired, malformed, and tampered tokens", async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    );
    const publicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey & { kid?: string };
    publicJwk.kid = "test-kid-1";

    const mockFetch: typeof fetch = async function strictJwksFetch(this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError("Illegal invocation");
      }
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const env = { CF_ACCESS_TEAM_DOMAIN: "taji-test.cloudflareaccess.com", CF_ACCESS_AUD: "aud-tag-123" };
    const nowMs = Date.parse("2026-12-31T12:00:00Z");
    const validExp = Math.floor(nowMs / 1000) + 3600;
    const validIss = "https://taji-test.cloudflareaccess.com";

    // Missing header -> 401
    const missing = await verifyAdminAccess(new Request("https://nyc-rentals.laudebugs.me/api/admin/overview"), env, {
      fetchImpl: mockFetch,
      nowMs,
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(401);

    // Valid RS256 JWT -> 200
    const validJwt = await signJwt(
      pair.privateKey,
      { alg: "RS256", kid: "test-kid-1" },
      { aud: ["aud-tag-123"], iss: validIss, exp: validExp, nbf: validExp - 7200, email: "owner@laudebugs.me" },
    );
    const valid = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": validJwt },
      }),
      env,
      { fetchImpl: mockFetch, nowMs },
    );
    expect(valid).toEqual({ ok: true, email: "owner@laudebugs.me", authMode: "cloudflare-access" });

    // Wrong AUD -> 403
    const wrongAudJwt = await signJwt(
      pair.privateKey,
      { alg: "RS256", kid: "test-kid-1" },
      { aud: ["wrong-aud"], iss: validIss, exp: validExp, email: "owner@laudebugs.me" },
    );
    const wrongAud = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": wrongAudJwt },
      }),
      env,
      { fetchImpl: mockFetch, nowMs },
    );
    expect(wrongAud.ok).toBe(false);
    if (!wrongAud.ok) expect(wrongAud.status).toBe(403);

    // Wrong ISS -> 403
    const wrongIssJwt = await signJwt(
      pair.privateKey,
      { alg: "RS256", kid: "test-kid-1" },
      { aud: ["aud-tag-123"], iss: "https://evil.cloudflareaccess.com", exp: validExp, email: "owner@laudebugs.me" },
    );
    const wrongIss = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": wrongIssJwt },
      }),
      env,
      { fetchImpl: mockFetch, nowMs },
    );
    expect(wrongIss.ok).toBe(false);
    if (!wrongIss.ok) expect(wrongIss.status).toBe(403);

    // Future NBF -> 403
    const futureNbfJwt = await signJwt(
      pair.privateKey,
      { alg: "RS256", kid: "test-kid-1" },
      { aud: ["aud-tag-123"], iss: validIss, exp: validExp, nbf: validExp - 10, email: "owner@laudebugs.me" },
    );
    const futureNbf = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": futureNbfJwt },
      }),
      env,
      { fetchImpl: mockFetch, nowMs },
    );
    expect(futureNbf.ok).toBe(false);
    if (!futureNbf.ok) expect(futureNbf.status).toBe(403);

    // Expired -> 403
    const expiredJwt = await signJwt(
      pair.privateKey,
      { alg: "RS256", kid: "test-kid-1" },
      { aud: ["aud-tag-123"], iss: validIss, exp: Math.floor(nowMs / 1000) - 60, email: "owner@laudebugs.me" },
    );
    const expired = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": expiredJwt },
      }),
      env,
      { fetchImpl: mockFetch, nowMs },
    );
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.status).toBe(403);

    // Malformed signature characters -> 403 (must not throw 500)
    const malformedSigJwt = `${validJwt.split(".").slice(0, 2).join(".")}.%%%not-base64%%%`;
    const malformed = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": malformedSigJwt },
      }),
      env,
      { fetchImpl: mockFetch, nowMs },
    );
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) expect(malformed.status).toBe(403);

    // Tampered payload with original signature -> 403
    const parts = validJwt.split(".");
    const tamperedPayload = toBase64Url(
      JSON.stringify({ aud: ["aud-tag-123"], iss: validIss, exp: validExp, email: "attacker@evil.com" }),
    );
    const tampered = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": `${parts[0]}.${tamperedPayload}.${parts[2]}` },
      }),
      env,
      { fetchImpl: mockFetch, nowMs },
    );
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) expect(tampered.status).toBe(403);
  });
});

const violation = (columns: CityRow): CityRow => ({ buildingid: "77001", violationstatus: "Open", ...columns });

const CITY_ROWS = {
  "vy5i-a666": [
    {
      lottery_id: "4401",
      lottery_name: "Astoria Commons",
      borough: "QN",
      postcode: "11102",
      unit_count: "42",
      lottery_start_date: "2026-12-01T00:00:00.000",
      lottery_end_date: "2027-02-01T00:00:00.000",
      applied_income_ami_low: "20",
      applied_income_ami_moderate: "22",
    },
  ],
  "wvxf-dwi5": [violation({ class: "C" }), violation({ class: "B" }), violation({ class: "B" })],
  "ygpa-z7cr": [
    {
      complaint_id: "1",
      building_id: "77001",
      major_category: "HEAT/HOT WATER",
      received_date: "2026-11-15T00:00:00.000",
    },
  ],
  "wz6d-d3jb": [{ building_id: "77001", infested_dwelling_unit_count: "1" }],
  "59kj-x8nc": [
    { buildingid: "77001", caseopendate: "2026-11-15T00:00:00.000", casetype: "Tenant Action", casestatus: "PENDING" },
  ],
  "6z8x-wfk4": [
    {
      bin: "1000001",
      court_index_number: "LT-1",
      executed_date: "2026-11-15T00:00:00.000",
      residential_commercial_ind: "Residential",
      ejectment: "Not an Ejectment",
    },
  ],
  "rbx6-tga4": [
    { bin: "1000001", job_filing_number: "M1-I1", work_type: "Plumbing", issued_date: "2026-11-15T00:00:00.000" },
  ],
  "w9ak-ipjd": [{ job_filing_number: "Z1-I1", job_type: "New Building" }],
  "ipu4-2q9a": [{ bin__: "1000001", job__: "2", job_type: "A2", issuance_date: "11/15/2026" }],
  "bnx9-e6tj": [
    {
      document_id: "2026121500001001",
      doc_type: "DEED",
      recorded_datetime: "2026-12-15T10:30:00.000",
      good_through_date: "2026-12-31T00:00:00.000",
    },
    {
      document_id: "2026121500001002",
      doc_type: "MTGE",
      recorded_datetime: "2026-12-16T10:30:00.000",
      good_through_date: "2026-12-31T00:00:00.000",
    },
  ],
  "8h5j-fqxa": [{ document_id: "2026121500001001", borough: "1", block: "1000", lot: "7501" }],
};

function createMockUpstreamFetch(options: { failAcris?: boolean } = {}): typeof fetch {
  const cityFetch = createFakeCityFetch(CITY_ROWS);
  // Mirrors Cloudflare Workers' native `fetch`, which throws Illegal invocation if called as a method on a context object.
  return async function strictWorkerFetch(this: unknown, input) {
    if (this !== undefined && this !== globalThis) {
      throw new TypeError("Illegal invocation: function called with incorrect `this` reference.");
    }
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith(".pdf")) return new Response(createPdf("Immediate Vacancies"));
    if (url.includes("nychdc.com/api/re-rentals")) {
      const page = new URL(url).searchParams.get("current-page") ?? "1";
      const pageJson =
        page === "1"
          ? [
              {
                nid: "9001",
                title: "Harlem River Towers",
                address: "100 W 145th St, New York, NY 10039",
                borough: "Manhattan",
                lat: "40.8211",
                lng: "-73.9389",
                size: ["1BR", "2BR"],
                pdf: "/sites/default/files/9001.pdf",
              },
            ]
          : [
              {
                nid: "9002",
                title: "River Rock Apartments",
                address: "200 Kent Ave, Brooklyn, NY 11249",
                borough: "Brooklyn",
                pdf: "/sites/default/files/9002.pdf",
              },
            ];
      return new Response(
        JSON.stringify({
          pagination: { "page-count": 2, "total-results": 2 },
          json: pageJson,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("station_information.json")) {
      return new Response(
        JSON.stringify({
          data: {
            stations: [
              { station_id: "cb-101", name: "W 45 St & 10 Ave", lat: 40.7618, lon: -73.9939 },
              { station_id: "cb-102", name: "Bedford Ave & N 7 St", lat: 40.7175, lon: -73.9571 },
            ],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (options.failAcris && url.includes("bnx9-e6tj.json")) return new Response("Upstream 503", { status: 503 });
    if (url.startsWith("https://data.cityofnewyork.us/")) return cityFetch(input);
    if (url.includes("housinganywhere.com/s/New-York--United-States")) {
      const html = `<html><script>window.__PRELOADED_CONFIG__ = {"typesense":{"host":"https://typesense.hainternal.dev","collection":"prod_listings","apiKey":"mock-public-key"}};</script></html>`;
      return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    }
    if (url.includes("typesense.hainternal.dev/multi_search")) {
      return new Response(
        JSON.stringify({
          results: [
            {
              found_docs: 2,
              page: 1,
              grouped_hits: [
                {
                  group_key: ["1"],
                  hits: [
                    {
                      document: {
                        internalID: 2123643,
                        propertyType: "APARTMENT",
                        unitTypePath: "/room/ut1457726/us/Brooklyn/central-ave",
                        street: "Central Ave",
                        neighborhood: "Bushwick",
                        city: "Brooklyn",
                        utilities: "I",
                        pricingValues: { flat: 1569, monthly: { "m-01": 1595 } },
                        bookableDateFromStart: "0001-01-01T00:00:00Z",
                        minimumStayMonths: 3,
                        facility_bedroom_count: "1",
                        facility_total_size: "650",
                        advertiserFirstName: "Leo",
                        landlordType: "rental-company",
                        successfulMoveInsCount: 2,
                      },
                    },
                  ],
                },
                {
                  group_key: ["2"],
                  hits: [
                    {
                      document: {
                        internalID: 2459619,
                        propertyType: "STUDIO",
                        unitTypePath: "/room/ut1760569/us/New-York-City/gold-street",
                        street: "Gold Street",
                        neighborhood: "Financial District",
                        city: "New York City",
                        utilities: "E",
                        pricingValues: { flat: null, monthly: { "m-02": 2650, "m-03": 2790 } },
                        bookableDateFromStart: "2027-02-01T00:00:00Z",
                        minimumStayMonths: 6,
                        facility_bedroom_count: "0",
                        facility_total_size: "89825",
                        advertiserFirstName: "Maya",
                        landlordType: "private-landlord",
                        successfulMoveInsCount: 0,
                      },
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    const fixture = matchOperatorFixtureResponse(url) ?? matchTelegramAndHpdListFixture(url);
    if (fixture) return fixture;
    return new Response("Not mocked", { status: 404 });
  };
}

describe("Ingestion runner & /api/admin endpoints", () => {
  let db: DatabaseSync;
  let env: AdminRouteEnv;

  beforeEach(() => {
    db = createDbWithOneBuilding();
    env = { DB: createSqliteD1Adapter(db) };
  });

  afterEach(() => {
    db.close();
  });

  it("supports dry-run manual trigger without mutating D1 target tables or masking prior status", async () => {
    const req = new Request("http://localhost:3000/api/admin/pipelines/citibike-stations/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dryRun: true }),
    });
    const res = await handleAdminRoute(req, env, { fetchImpl: createMockUpstreamFetch() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { run: IngestionRunItem };
    expect(body.run.status).toBe("dry_run");
    expect(body.run.dryRun).toBe(true);
    expect(body.run.recordsFetched).toBe(2);
    expect(body.run.recordsUpserted).toBe(2);

    const stopCount = db.prepare("SELECT COUNT(*) AS cnt FROM transit_stops").get() as { cnt: number };
    expect(stopCount.cnt).toBe(0);
    const pipelineRow = db
      .prepare("SELECT last_status FROM ingestion_pipelines WHERE pipeline_id = 'citibike-stations'")
      .get() as { last_status: string | null };
    expect(pipelineRow.last_status).toBeNull();
  });

  it("runs all live pipeline transforms via Cron, preserves enriched columns, writes cursors, and skips non-due pipelines on next tick", async () => {
    // Pre-seed enriched columns on Housing Connect lottery row to confirm ON CONFLICT preserves them.
    db.exec(`
      INSERT INTO affordable_pathways (
        pathway_id, pathway_kind, project_name, open_now, waiting_list,
        address_raw, rent_min, rent_max, bed_sizes, retrieved_on
      ) VALUES ('hc:4401', 'open-lottery', 'Old Name', 1, 0, '25-10 30th Ave', 1450, 2600, '|1|2|', '2026-12-01');
    `);

    const nowMs = Date.parse("2026-12-31T07:00:00Z");
    const runs = await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch(),
      nowMs,
    });
    expect(runs).toHaveLength(16);
    expect(runs.every((r) => r.status === "succeeded")).toBe(true);

    // 1. NYCHDC re-rentals (multi-page JSON API + the notice as fallback lottery_url)
    const nychdcRow = db
      .prepare("SELECT project_name, open_now, borough FROM affordable_pathways WHERE pathway_kind = 'nychdc-rerental'")
      .get() as { project_name: string; open_now: number; borough: string };
    expect(nychdcRow).toEqual({ project_name: "Harlem River Towers", open_now: 1, borough: "Manhattan" });
    const nychdcPage2 = db
      .prepare(
        "SELECT project_name, lottery_url, source_url FROM affordable_pathways WHERE project_name = 'River Rock Apartments'",
      )
      .get() as { project_name: string; lottery_url: string; source_url: string };
    expect(nychdcPage2).toEqual({
      project_name: "River Rock Apartments",
      lottery_url: "https://www.nychdc.com/sites/default/files/9002.pdf",
      source_url: "https://www.nychdc.com/find-re-rentals",
    });

    // 2. Housing Connect lotteries (must read the city's unit counts, and preserve what the city does not publish)
    const hcRow = db
      .prepare(
        "SELECT project_name, borough, address_raw, eli_units, li_units, mi_units, rent_min, rent_max, bed_sizes FROM affordable_pathways WHERE pathway_id = 'hc:4401'",
      )
      .get();
    expect(hcRow).toEqual({
      project_name: "Astoria Commons",
      borough: "Queens",
      address_raw: "25-10 30th Ave",
      eli_units: null,
      li_units: 20,
      mi_units: 22,
      rent_min: 1450,
      rent_max: 2600,
      bed_sizes: "|1|2|",
    });

    // 3. Citi Bike GBFS + cursor persistence
    const stops = db.prepare("SELECT COUNT(*) AS cnt FROM transit_stops WHERE mode = 'citibike'").get() as {
      cnt: number;
    };
    expect(stops.cnt).toBe(2);

    // 4. HPD Building Record (open violations + heat + bedbugs)
    const recordRow = db
      .prepare(
        "SELECT open_violations_total, open_violations_b, open_violations_c, heat_complaints_12m, bedbug_infested_units FROM building_record WHERE bbl = '1010007501'",
      )
      .get() as {
      open_violations_total: number;
      open_violations_b: number;
      open_violations_c: number;
      heat_complaints_12m: number;
      bedbug_infested_units: number;
    };
    expect(recordRow).toEqual({
      open_violations_total: 3,
      open_violations_b: 2,
      open_violations_c: 1,
      heat_complaints_12m: 1,
      bedbug_infested_units: 1,
    });

    // 5. ACRIS Recent Deeds + timestamp cursor persistence
    const acrisRow = db
      .prepare("SELECT last_deed_date FROM building_attributes_and_freshness WHERE bbl = '1010007501'")
      .get() as { last_deed_date: string };
    expect(acrisRow.last_deed_date).toBe("2026-12-15");
    const acrisCursor = db
      .prepare("SELECT cursor_json FROM ingestion_pipelines WHERE pipeline_id = 'acris-recent-deeds'")
      .get() as { cursor_json: string };
    expect(JSON.parse(acrisCursor.cursor_json)).toEqual({
      extractDate: "2026-12-31T00:00:00.000",
      documentId: "2026121500001001",
    });

    // 6. HousingAnywhere NYC (USD pricing, forward-dated availability, bogus sqft dropped)
    const haImmediate = db
      .prepare(
        "SELECT borough, rent, beds, sqft, available_date, available_immediate, lister_role, availability_tier FROM listings WHERE listing_key = 'housinganywhere:2123643'",
      )
      .get() as Record<string, unknown>;
    expect(haImmediate).toEqual({
      borough: "Brooklyn",
      rent: 1569,
      beds: 1,
      sqft: 650,
      available_date: null,
      available_immediate: 1,
      lister_role: "manager",
      availability_tier: "verified",
    });
    const haFuture = db
      .prepare(
        "SELECT borough, rent, beds, sqft, available_date, available_immediate, lister_role, availability_tier FROM listings WHERE listing_key = 'housinganywhere:2459619'",
      )
      .get() as Record<string, unknown>;
    expect(haFuture).toEqual({
      borough: "Manhattan",
      rent: 2650,
      beds: 0,
      sqft: null,
      available_date: "2027-02-01",
      available_immediate: 0,
      lister_role: "owner",
      availability_tier: "claimed",
    });
    const haSource = db
      .prepare("SELECT record_count FROM data_sources WHERE source_id = 'pipeline:housinganywhere-nyc'")
      .get() as { record_count: number };
    expect(haSource.record_count).toBe(2);

    // Running Cron 1 hour later must skip all pipelines (next_due_at > now)
    const secondTick = await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch(),
      nowMs: nowMs + 60 * 60 * 1000,
    });
    expect(secondTick).toHaveLength(0);
  });

  it("runs a daily pipeline on the next day's Cron, even when that starts a few seconds earlier", async () => {
    await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch(),
      nowMs: Date.parse("2026-12-31T07:00:30Z"),
    });
    const nextDay = await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch(),
      nowMs: Date.parse("2027-01-01T07:00:00Z"),
    });
    expect(nextDay.map((run) => run.pipelineId)).toContain("hpd-building-record");
    expect(nextDay.map((run) => run.pipelineId)).not.toContain("citibike-stations");
  });

  it("keeps the daily schedule after a manual run", async () => {
    const options = { fetchImpl: createMockUpstreamFetch() };
    const at = (iso: string) => ({ ...options, nowMs: Date.parse(iso) });
    await runDuePipelines(env.DB as D1Database, at("2026-12-31T07:00:00Z"));
    await runPipelineById(env.DB as D1Database, "hpd-building-record", {
      ...at("2026-12-31T15:00:00Z"),
      trigger: "manual",
    });
    const nextDay = await runDuePipelines(env.DB as D1Database, at("2027-01-01T07:00:00Z"));
    expect(nextDay.map((run) => run.pipelineId)).toContain("hpd-building-record");
  });

  it("isolates upstream failures during Cron so remaining due pipelines still succeed and surfaces them in /api/admin endpoints", async () => {
    const runs = await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch({ failAcris: true }),
      nowMs: Date.parse("2026-12-31T07:00:00Z"),
    });
    expect(runs).toHaveLength(16);
    const failed = runs.filter((r) => r.status === "failed");
    const succeeded = runs.filter((r) => r.status === "succeeded");
    expect(failed.map((r) => r.pipelineId)).toEqual(["acris-recent-deeds"]);
    expect(succeeded).toHaveLength(15);

    // GET /api/admin/overview
    const overviewReq = new Request("http://localhost:3000/api/admin/overview");
    const overviewRes = await handleAdminRoute(overviewReq, env);
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as AdminOverviewResponse;
    expect(overview.summary.totalPipelines).toBe(16);
    expect(overview.summary.failingPipelines).toBe(1);
    expect(overview.sources.length).toBeGreaterThanOrEqual(5);

    // GET /api/admin/pipelines
    const pipelinesReq = new Request("http://localhost:3000/api/admin/pipelines");
    const pipelinesRes = await handleAdminRoute(pipelinesReq, env);
    expect(pipelinesRes.status).toBe(200);
    const pipelinesBody = (await pipelinesRes.json()) as { pipelines: IngestionPipelineItem[] };
    expect(pipelinesBody.pipelines).toHaveLength(16);

    // GET /api/admin/runs?pipeline_id=acris-recent-deeds&status=failed
    const runsReq = new Request(
      "http://localhost:3000/api/admin/runs?pipeline_id=acris-recent-deeds&status=failed&limit=10",
    );
    const runsRes = await handleAdminRoute(runsReq, env);
    expect(runsRes.status).toBe(200);
    const runsBody = (await runsRes.json()) as { runs: IngestionRunItem[] };
    expect(runsBody.runs).toHaveLength(1);
    expect(runsBody.runs[0]?.errorMessage).toContain("HTTP 503");
    expect(runsBody.runs[0]?.errorMessage).toContain("Upstream 503");

    // PATCH /api/admin/pipelines/:id toggle + cross-site mutation guard
    const csrfReq = new Request("http://localhost:3000/api/admin/pipelines/acris-recent-deeds", {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ enabled: false }),
    });
    const csrfRes = await handleAdminRoute(csrfReq, env);
    expect(csrfRes.status).toBe(403);

    const toggleReq = new Request("http://localhost:3000/api/admin/pipelines/acris-recent-deeds", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    });
    const toggleRes = await handleAdminRoute(toggleReq, env);
    expect(toggleRes.status).toBe(200);
    const toggled = (await toggleRes.json()) as { pipeline: IngestionPipelineItem };
    expect(toggled.pipeline.enabled).toBe(false);

    // Missing __PRELOADED_CONFIG__ in HousingAnywhere bootstrap fails cleanly with 502 and stores error_message
    const badHaReq = new Request("http://localhost:3000/api/admin/pipelines/housinganywhere-nyc/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dryRun: false }),
    });
    const badHaRes = await handleAdminRoute(badHaReq, env, {
      fetchImpl: async () => new Response("<html>No config</html>", { status: 200 }),
    });
    expect(badHaRes.status).toBe(502);
    const badHaBody = (await badHaRes.json()) as { run: IngestionRunItem };
    expect(badHaBody.run.status).toBe("failed");
    expect(badHaBody.run.errorMessage).toContain("__PRELOADED_CONFIG__");

    // Malformed JSON on HTTP 200 reports a clear Invalid JSON error
    const badJsonReq = new Request("http://localhost:3000/api/admin/pipelines/citibike-stations/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ dryRun: false }),
    });
    const badJsonRes = await handleAdminRoute(badJsonReq, env, {
      fetchImpl: async () => new Response("<html>not json</html>", { status: 200 }),
    });
    expect(badJsonRes.status).toBe(502);
    const badJsonBody = (await badJsonRes.json()) as { run: IngestionRunItem };
    expect(badJsonBody.run.status).toBe("failed");
    expect(badJsonBody.run.errorMessage).toContain("Invalid JSON from");
  });
});
