import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWhenAllowed } from "../../src/web/lib/fetch-when-allowed";

const refusal = () => new Response(null, { status: 429, headers: { "retry-after": "20" } });

describe("reading data after asking too often", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits as long as the answer says, then asks once more", async () => {
    const ask = vi.fn().mockResolvedValueOnce(refusal()).mockResolvedValueOnce(new Response("ok"));
    vi.stubGlobal("fetch", ask);
    const answer = fetchWhenAllowed("/api/managers", new AbortController().signal);
    await vi.advanceTimersByTimeAsync(19_000);
    expect(ask).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect((await answer).status).toBe(200);
  });

  it("stops waiting when the visitor moves on", async () => {
    const ask = vi.fn().mockResolvedValue(refusal());
    vi.stubGlobal("fetch", ask);
    const visit = new AbortController();
    const answer = fetchWhenAllowed("/api/managers", visit.signal);
    const outcome = expect(answer).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(1_000);
    visit.abort();
    await outcome;
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
