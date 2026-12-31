import { describe, expect, it } from "vitest";
import { type ApiEnv, handleApiRoute } from "../../src/worker/api-router";

// Health, 405, and 404 routes do not read env.DB.
const stubEnv = {} as ApiEnv;

describe("handleApiRoute", () => {
  it("returns 200 JSON for GET /api/health", async () => {
    const res = await handleApiRoute(new Request("https://nyc-rentals.laudebugs.me/api/health"), stubEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("content-type")).toContain("application/json");
    expect(await res?.json()).toEqual({ ok: true, service: "nyc-rentals" });
  });

  it("returns 200 with empty body for HEAD /api/health", async () => {
    const res = await handleApiRoute(
      new Request("https://nyc-rentals.laudebugs.me/api/health", { method: "HEAD" }),
      stubEnv,
    );
    expect(res?.status).toBe(200);
    expect(await res?.text()).toBe("");
  });

  it("returns 405 Method Not Allowed with Allow header for POST /api/health", async () => {
    const res = await handleApiRoute(
      new Request("https://nyc-rentals.laudebugs.me/api/health", { method: "POST" }),
      stubEnv,
    );
    expect(res?.status).toBe(405);
    expect(res?.headers.get("allow")).toBe("GET, HEAD");
    expect(await res?.json()).toEqual({ error: "Method not allowed", path: "/api/health" });
  });

  it("returns 404 JSON for unknown /api/* and bare /api routes", async () => {
    for (const path of ["/api", "/api/", "/api/unknown"]) {
      const res = await handleApiRoute(new Request(`https://nyc-rentals.laudebugs.me${path}`), stubEnv);
      expect(res?.status).toBe(404);
      expect(res?.headers.get("content-type")).toContain("application/json");
      expect(await res?.json()).toEqual({ error: "Not found", path });
    }
  });

  it("returns null for non-API page routes including /api-foo prefix", () => {
    expect(handleApiRoute(new Request("https://nyc-rentals.laudebugs.me/"), stubEnv)).toBeNull();
    expect(handleApiRoute(new Request("https://nyc-rentals.laudebugs.me/api-foo"), stubEnv)).toBeNull();
  });
});
