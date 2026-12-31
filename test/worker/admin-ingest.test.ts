import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
  ]) {
    db.exec(readFileSync(resolve(process.cwd(), migration), "utf8"));
  }
  return db;
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64").replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function createSignedAccessFixture(payload: Record<string, unknown>) {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const publicJwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey & { kid?: string };
  publicJwk.kid = "test-kid-1";

  const headerSeg = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid: "test-kid-1" })));
  const payloadSeg = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sigBuf = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    pair.privateKey,
    new TextEncoder().encode(`${headerSeg}.${payloadSeg}`),
  );
  const jwt = `${headerSeg}.${payloadSeg}.${toBase64Url(new Uint8Array(sigBuf))}`;
  const jwksFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ keys: [publicJwk] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  return { jwt, jwksFetch };
}

describe("Cloudflare Access JWT verification (verifyAdminAccess)", () => {
  it("fails closed with 401 on non-localhost when Access env vars are unset and allows localhost dev", async () => {
    const prodRes = await verifyAdminAccess(new Request("https://nyc-rentals.laudebugs.me/api/admin/overview"), {});
    expect(prodRes.ok).toBe(false);
    if (!prodRes.ok) expect(prodRes.status).toBe(401);

    const localRes = await verifyAdminAccess(new Request("http://localhost:5173/api/admin/overview"), {});
    expect(localRes).toEqual({ ok: true, email: "local-dev@localhost", authMode: "local-dev" });
  });

  it("verifies valid RS256 Cloudflare Access JWTs and rejects missing, expired, or wrong-aud tokens", async () => {
    const nowMs = Date.UTC(2026, 11, 31, 15, 0, 0);
    const expSec = Math.floor(nowMs / 1000) + 3600;
    const { jwt, jwksFetch } = await createSignedAccessFixture({
      aud: ["aud-nyc-rentals-123"],
      exp: expSec,
      email: "owner@laudebugs.me",
    });

    const env = { CF_ACCESS_TEAM_DOMAIN: "laudebugs", CF_ACCESS_AUD: "aud-nyc-rentals-123" };

    const missing = await verifyAdminAccess(new Request("https://nyc-rentals.laudebugs.me/api/admin/overview"), env, {
      fetchImpl: jwksFetch,
      nowMs,
    });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(401);

    const valid = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": jwt },
      }),
      env,
      { fetchImpl: jwksFetch, nowMs },
    );
    expect(valid).toEqual({ ok: true, email: "owner@laudebugs.me", authMode: "cloudflare-access" });

    const wrongAud = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": jwt },
      }),
      { CF_ACCESS_TEAM_DOMAIN: "laudebugs", CF_ACCESS_AUD: "other-aud" },
      { fetchImpl: jwksFetch, nowMs },
    );
    expect(wrongAud.ok).toBe(false);
    if (!wrongAud.ok) expect(wrongAud.status).toBe(403);

    const expired = await verifyAdminAccess(
      new Request("https://nyc-rentals.laudebugs.me/api/admin/overview", {
        headers: { "cf-access-jwt-assertion": jwt },
      }),
      env,
      { fetchImpl: jwksFetch, nowMs: nowMs + 7_200_000 },
    );
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.status).toBe(403);
  });
});

describe("Cloudflare ingestion pipelines, Cron runner, and /api/admin/* endpoints", () => {
  let sqlite: DatabaseSync;
  let env: AdminRouteEnv;

  beforeAll(() => {
    sqlite = createMigratedDb();
    env = { DB: createSqliteD1Adapter(sqlite) };
  });

  afterAll(() => {
    sqlite.close();
  });

  const mockUpstreamFetch: typeof fetch = async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith("https://www.nychdc.com/api/re-rentals")) {
      return new Response(
        JSON.stringify({
          pagination: { "page-count": 1 },
          json: [
            {
              nid: "8875",
              title: "River Rock Apartments",
              borough: "Brooklyn",
              address: "774 ROCKAWAY AVENUE, BROOKLYN, NY 11212",
              pdf: "/sites/default/files/river-rock.pdf",
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (url.startsWith("https://data.cityofnewyork.us/resource/vy5i-a666.json")) {
      return new Response(
        JSON.stringify([
          {
            lottery_id: "5001",
            lottery_name: "Active Tower",
            borough: "MN",
            lottery_end_date: "2099-01-01",
            unit_count: "14",
          },
          {
            lottery_id: "5002",
            lottery_name: "Expired Tower",
            borough: "BK",
            lottery_end_date: "2020-01-01",
            unit_count: "5",
          },
        ]),
        { status: 200 },
      );
    }
    if (url.startsWith("https://gbfs.citibikenyc.com/")) {
      return new Response(
        JSON.stringify({
          data: {
            stations: [{ station_id: "st-1", name: "W 45 St & 10 Ave", lat: 40.761, lon: -73.993, capacity: 41 }],
          },
        }),
        { status: 200 },
      );
    }
    if (url.startsWith("https://data.cityofnewyork.us/resource/wvxf-dwi5.json")) {
      return new Response(
        JSON.stringify([{ violationid: "V1", boroid: "1", block: "1000", lot: "7501", class: "C" }]),
        { status: 200 },
      );
    }
    if (url.startsWith("https://data.cityofnewyork.us/resource/bnx9-e6tj.json")) {
      return new Response(JSON.stringify([{ document_id: "DOC99", recorded_datetime: "2026-12-20T00:00:00.000" }]), {
        status: 200,
      });
    }
    if (url.startsWith("https://data.cityofnewyork.us/resource/8h5j-fqxa.json")) {
      return new Response(JSON.stringify([{ document_id: "DOC99", borough: "1", block: "1000", lot: "7501" }]), {
        status: 200,
      });
    }
    return new Response("Not found", { status: 404 });
  };

  it("supports dry-run manual trigger without mutating target data tables", async () => {
    const res = await handleAdminRoute(
      new Request("http://localhost:5173/api/admin/pipelines/nychdc-rerentals/run", {
        method: "POST",
        body: JSON.stringify({ dryRun: true }),
      }),
      env,
      { fetchImpl: mockUpstreamFetch },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { run: IngestionRunItem };
    expect(body.run.status).toBe("dry_run");
    expect(body.run.dryRun).toBe(true);
    expect(body.run.recordsFetched).toBe(1);
    expect(body.run.recordsUpserted).toBe(0);

    const row = sqlite.prepare("SELECT COUNT(*) AS c FROM affordable_pathways").get() as { c: number };
    expect(row.c).toBe(0);
  });

  it("toggles pipeline enabled state via PATCH and skips disabled pipelines during Cron", async () => {
    const patchRes = await handleAdminRoute(
      new Request("http://localhost:5173/api/admin/pipelines/acris-recent-deeds", {
        method: "PATCH",
        body: JSON.stringify({ enabled: false }),
      }),
      env,
    );
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { pipeline: IngestionPipelineItem };
    expect(patched.pipeline.enabled).toBe(false);

    const runs = await runDuePipelines(env.DB, {
      fetchImpl: mockUpstreamFetch,
      now: new Date("2026-12-31T07:00:00.000Z"),
    });
    expect(runs.map((r) => r.pipelineId)).toEqual([
      "citibike-stations",
      "housing-connect-lotteries",
      "hpd-building-record",
      "nychdc-rerentals",
    ]);
    expect(runs.every((r) => r.status === "succeeded")).toBe(true);

    // Verify Housing Connect skipped expired lottery and kept active one
    const lotRow = sqlite
      .prepare("SELECT pathway_id, total_affordable_units FROM affordable_pathways WHERE pathway_kind = 'open-lottery'")
      .all() as Array<{ pathway_id: string; total_affordable_units: number }>;
    expect(lotRow).toEqual([{ pathway_id: "lot_live_5001", total_affordable_units: 14 }]);

    // Verify Citi Bike station capacity upserted
    const cbRow = sqlite.prepare("SELECT stop_id, capacity FROM transit_stops WHERE mode = 'citibike'").get() as {
      stop_id: string;
      capacity: number;
    };
    expect(cbRow).toEqual({ stop_id: "citibike:st-1", capacity: 41 });
  });

  it("isolates upstream failures in Cron and surfaces them in /api/admin/overview", async () => {
    // Re-enable acris-recent-deeds and force it to fail while leaving others healthy
    await handleAdminRoute(
      new Request("http://localhost:5173/api/admin/pipelines/acris-recent-deeds", {
        method: "PATCH",
        body: JSON.stringify({ enabled: true }),
      }),
      env,
    );

    const failingFetch: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("bnx9-e6tj")) return new Response("Upstream error", { status: 503 });
      return mockUpstreamFetch(input);
    };

    const failRes = await handleAdminRoute(
      new Request("http://localhost:5173/api/admin/pipelines/acris-recent-deeds/run", { method: "POST" }),
      env,
      { fetchImpl: failingFetch },
    );
    expect(failRes.status).toBe(200);
    const failedRun = ((await failRes.json()) as { run: IngestionRunItem }).run;
    expect(failedRun.status).toBe("failed");
    expect(failedRun.errorMessage).toContain("503");

    const overviewRes = await handleAdminRoute(new Request("http://localhost:5173/api/admin/overview"), env);
    expect(overviewRes.status).toBe(200);
    const overview = (await overviewRes.json()) as AdminOverviewResponse;
    expect(overview.summary.totalPipelines).toBe(5);
    expect(overview.summary.failingPipelines).toBe(1);
    expect(overview.sources.length).toBeGreaterThanOrEqual(4);
  });
});
