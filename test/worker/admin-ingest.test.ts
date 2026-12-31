import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AdminOverviewResponse, IngestionPipelineItem, IngestionRunItem } from "../../src/shared/types";
import { verifyAdminAccess } from "../../src/worker/admin/access";
import { type AdminRouteEnv, handleAdminRoute } from "../../src/worker/api/admin";
import { runDuePipelines } from "../../src/worker/ingest/runner";
import { createSqliteD1Adapter } from "./sqlite-d1";

function createMigratedDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  for (const migration of [
    "migrations/0001_initial.sql",
    "migrations/0002_enrichment_tables.sql",
    "migrations/0003_transit_and_benchmarks.sql",
    "migrations/0004_building_record.sql",
    "migrations/0005_affordable_facts.sql",
    "migrations/0006_ingestion_runs.sql",
    "migrations/0008_housinganywhere_pipeline.sql",
  ]) {
    db.exec(readFileSync(resolve(process.cwd(), migration), "utf8"));
  }
  db.exec(`
    INSERT INTO buildings (
      bbl, bin, borough, address, zipcode, latitude, longitude, lat_bucket, lon_bucket,
      bldg_class, building_category, units_res, units_total, num_floors, year_built,
      is_condo, rgb_stabilized, owner_tier, agent_tier, observed_listing_count,
      active_listing_count, forward_dated_count, has_direct_contact, retrieved_on
    ) VALUES (
      '1010007501', '1000001', 'Manhattan', '500 W 45TH ST', '10036', 40.7615, -73.9935, 4076, -7400,
      'R4', 'elevator', 240, 245, 28, 2018, 1, 1, 'large', 'institutional', 2, 2, 1, 1, '2026-12-31'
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

    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });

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

function createMockUpstreamFetch(options: { failAcris?: boolean } = {}): typeof fetch {
  return async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes("nychdc.com/find-re-rentals")) {
      const html = `<html><body><script data-drupal-selector="drupal-settings-json">${JSON.stringify({
        properties: [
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
        ],
      })}</script></body></html>`;
      return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    }
    if (url.includes("vy5i-a666.json")) {
      return new Response(
        JSON.stringify([
          {
            lottery_id: "4401",
            lottery_name: "Astoria Commons",
            borough: "Queens",
            postcode: "11102",
            address: "25-10 30th Ave",
            unit_count: "42",
            lottery_start_date: "2026-12-01T00:00:00.000",
            lottery_end_date: "2027-02-01T00:00:00.000",
            low_income_units: "20",
            moderate_income_units: "22",
          },
        ]),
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
    if (url.includes("wvxf-dwi5.json")) {
      return new Response(
        JSON.stringify([
          { bbl: "1010007501", class: "C", cnt: "3" },
          { bbl: "1010007501", class: "B", cnt: "5" },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("ygpa-z7cr.json")) {
      return new Response(JSON.stringify([{ bbl: "1010007501", cnt: "4" }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("wz6d-d3jb.json")) {
      return new Response(JSON.stringify([{ bbl: "1010007501", infested_dwelling_unit_count: "1" }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("bnx9-e6tj.json")) {
      if (options.failAcris) return new Response("Upstream 503", { status: 503 });
      return new Response(
        JSON.stringify([{ document_id: "2026121500001001", recorded_datetime: "2026-12-15T10:30:00.000" }]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("8h5j-fqxa.json")) {
      return new Response(
        JSON.stringify([{ document_id: "2026121500001001", borough: "1", block: "1000", lot: "7501" }]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("housinganywhere.com/s/New-York--United-States")) {
      const html = `<html><script>window.__PRELOADED_CONFIG__ = {"typesense":{"host":"https://typesense.hainternal.dev","collection":"prod_listings","apiKey":"mock-public-key"}};</script></html>`;
      return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
    }
    if (url.includes("typesense.hainternal.dev/multi_search")) {
      return new Response(
        JSON.stringify({
          results: [
            {
              found: 2,
              page: 1,
              grouped_hits: [
                {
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
    return new Response("Not mocked", { status: 404 });
  };
}

describe("Ingestion runner & /api/admin endpoints", () => {
  let db: DatabaseSync;
  let env: AdminRouteEnv;

  beforeEach(() => {
    db = createMigratedDb();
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

  it("runs all 5 live pipeline transforms via Cron, preserves enriched columns, writes cursors, and skips non-due pipelines on next tick", async () => {
    // Pre-seed enriched columns on Housing Connect lottery row to confirm ON CONFLICT preserves them.
    db.exec(`
      INSERT INTO affordable_pathways (
        pathway_id, pathway_kind, project_name, open_now, waiting_list,
        rent_min, rent_max, bed_sizes, retrieved_on
      ) VALUES ('hc:4401', 'open-lottery', 'Old Name', 1, 0, 1450, 2600, '|1|2|', '2026-12-01');
    `);

    const nowMs = Date.parse("2026-12-31T07:00:00Z");
    const runs = await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch(),
      nowMs,
    });
    expect(runs).toHaveLength(6);
    expect(runs.every((r) => r.status === "succeeded")).toBe(true);

    // 1. NYCHDC re-rentals (must set open_now = 1 so /api/affordable surfaces them)
    const nychdcRow = db
      .prepare("SELECT project_name, open_now, borough FROM affordable_pathways WHERE pathway_id = 'nychdc:9001'")
      .get() as { project_name: string; open_now: number; borough: string };
    expect(nychdcRow).toEqual({ project_name: "Harlem River Towers", open_now: 1, borough: "Manhattan" });

    // 2. Housing Connect lotteries (must preserve enriched rent_min/rent_max/bed_sizes)
    const hcRow = db
      .prepare(
        "SELECT project_name, rent_min, rent_max, bed_sizes FROM affordable_pathways WHERE pathway_id = 'hc:4401'",
      )
      .get() as { project_name: string; rent_min: number; rent_max: number; bed_sizes: string };
    expect(hcRow).toEqual({
      project_name: "Astoria Commons",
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
      open_violations_total: 8,
      open_violations_b: 5,
      open_violations_c: 3,
      heat_complaints_12m: 4,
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
    expect(JSON.parse(acrisCursor.cursor_json)).toEqual({ sinceTimestamp: "2026-12-15T10:30:00.000" });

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
    const haCursor = db
      .prepare("SELECT cursor_json FROM ingestion_pipelines WHERE pipeline_id = 'housinganywhere-nyc'")
      .get() as { cursor_json: string };
    expect(JSON.parse(haCursor.cursor_json)).toEqual({ page: 1, totalFound: 2, totalPages: 1 });
    const haSource = db
      .prepare("SELECT record_count FROM data_sources WHERE source_id = 'pipeline:housinganywhere-nyc'")
      .get() as { record_count: number };
    expect(haSource.record_count).toBe(2);

    // Running Cron 1 hour later must skip all 6 pipelines (next_due_at > now)
    const secondTick = await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch(),
      nowMs: nowMs + 60 * 60 * 1000,
    });
    expect(secondTick).toHaveLength(0);
  });

  it("isolates upstream failures during Cron so remaining due pipelines still succeed and surfaces them in /api/admin endpoints", async () => {
    const runs = await runDuePipelines(env.DB as D1Database, {
      fetchImpl: createMockUpstreamFetch({ failAcris: true }),
      nowMs: Date.parse("2026-12-31T07:00:00Z"),
    });
    expect(runs).toHaveLength(6);
    const failed = runs.filter((r) => r.status === "failed");
    const succeeded = runs.filter((r) => r.status === "succeeded");
    expect(failed.map((r) => r.pipelineId)).toEqual(["acris-recent-deeds"]);
    expect(succeeded).toHaveLength(5);

    // GET /api/admin/overview
    const overviewReq = new Request("http://localhost:3000/api/admin/overview");
    const overviewRes = await handleAdminRoute(overviewReq, env);
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as AdminOverviewResponse;
    expect(overview.summary.totalPipelines).toBe(6);
    expect(overview.summary.failingPipelines).toBe(1);
    expect(overview.sources.length).toBeGreaterThanOrEqual(5);

    // GET /api/admin/pipelines
    const pipelinesReq = new Request("http://localhost:3000/api/admin/pipelines");
    const pipelinesRes = await handleAdminRoute(pipelinesReq, env);
    expect(pipelinesRes.status).toBe(200);
    const pipelinesBody = (await pipelinesRes.json()) as { pipelines: IngestionPipelineItem[] };
    expect(pipelinesBody.pipelines).toHaveLength(6);

    // GET /api/admin/runs?pipeline_id=acris-recent-deeds&status=failed
    const runsReq = new Request(
      "http://localhost:3000/api/admin/runs?pipeline_id=acris-recent-deeds&status=failed&limit=10",
    );
    const runsRes = await handleAdminRoute(runsReq, env);
    expect(runsRes.status).toBe(200);
    const runsBody = (await runsRes.json()) as { runs: IngestionRunItem[] };
    expect(runsBody.runs).toHaveLength(1);
    expect(runsBody.runs[0]?.errorMessage).toContain("HTTP 503");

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
  });
});
