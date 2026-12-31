import { describe, expect, it } from "vitest";
import { withCommonHeaders } from "../../src/worker/response-headers";

const SITE = "https://nyc-rentals.laudebugs.me";

describe("the headers of every answer", () => {
  it("keep the data out of search results, and pages in", () => {
    const answerTo = (path: string) => withCommonHeaders(new Request(`${SITE}${path}`), new Response("x"));
    expect(answerTo("/api/buildings").headers.get("x-robots-tag")).toBe("noindex");
    expect(answerTo("/buildings/1000410001").headers.get("x-robots-tag")).toBeNull();
  });

  it("leave the status and the other headers as they were", () => {
    const partial = new Response("x", { status: 206, headers: { "content-range": "bytes 0-0/9" } });
    const response = withCommonHeaders(new Request(`${SITE}/map/nyc.pmtiles`), partial);
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 0-0/9");
    expect(response.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });
});
