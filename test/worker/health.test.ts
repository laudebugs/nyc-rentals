import { describe, expect, it } from "vitest";
import { type ApiEnv, handleApiRoute } from "../../src/worker/api-router";

const stubEnv = {} as ApiEnv;

describe("handleApiRoute", () => {
  it("returns 200 JSON for GET /api/health", async () => {
    const res = handleApiRoute(new Request("https://nyc-rentals.laudebugs.me/api/health"), stubEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(200);
    expect(res?.headers.get("content-type")).toContain("application/json");
    expect(await res?.json()).toEqual({ ok: true, service: "nyc-rentals" });
  });

  it("returns 200 with empty body for HEAD /api/health", async () => {
    const res = handleApiRoute(new Request("https://nyc-rentals.laudebugs.me/api/health", { method: "HEAD" }), stubEnv);
    expect(res?.status).toBe(200);
    expect(await res?.text()).toBe("");
  });

  it("returns 404 JSON for unknown /api/* routes instead of HTML fallback", async () => {
    const res = handleApiRoute(new Request("https://nyc-rentals.laudebugs.me/api/unknown"), stubEnv);
    expect(res).not.toBeNull();
    expect(res?.status).toBe(404);
    expect(res?.headers.get("content-type")).toContain("application/json");
    expect(await res?.json()).toEqual({ error: "Not found", path: "/api/unknown" });
  });

  it("returns null for non-API page routes so TanStack Start handles SSR", () => {
    const res = handleApiRoute(new Request("https://nyc-rentals.laudebugs.me/"), stubEnv);
    expect(res).toBeNull();
  });
});
