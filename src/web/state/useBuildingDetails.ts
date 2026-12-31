import { useCallback, useEffect, useState } from "react";
import type { BuildingDetailResponse } from "../../shared/types";
import { fetchWhenAllowed } from "../lib/fetch-when-allowed";

/** A long list would otherwise ask the API for every building at the same moment. */
const MOST_AT_ONCE = 4;

/** `missing`: we hold no such building, so asking again is no use. */
export type SavedDetail = BuildingDetailResponse | "missing" | "failed";
/** A building that is still on its way is not in the map. */
export type DetailsByBbl = ReadonlyMap<string, SavedDetail>;

export const isLoaded = (detail: SavedDetail | undefined): detail is BuildingDetailResponse =>
  typeof detail === "object";

async function readDetail(bbl: string, signal: AbortSignal): Promise<SavedDetail> {
  try {
    const response = await fetchWhenAllowed(`/api/buildings/${bbl}`, signal);
    if (response.status === 404) return "missing";
    if (!response.ok) throw new Error(`Building ${bbl} answered ${response.status}`);
    return (await response.json()) as BuildingDetailResponse;
  } catch (error) {
    if (!signal.aborted) console.error("Could not read a saved building", error);
    return "failed";
  }
}

/** The details of several buildings, each shown as soon as it arrives. */
export function useBuildingDetails(bbls: readonly string[]) {
  const [details, setDetails] = useState<DetailsByBbl>(new Map());
  const [attempt, setAttempt] = useState(0);
  const missingKey = bbls.filter((bbl) => !details.has(bbl)).join(",");
  // Each answer shortens `missingKey`, and must not restart the rest. Only another set of buildings does.
  const wantedKey = bbls.join(",");

  // biome-ignore lint/correctness/useExhaustiveDependencies: see `wantedKey` above.
  useEffect(() => {
    const request = new AbortController();
    // The readers share one queue, so each building is read once.
    const queue = missingKey.split(",").filter(Boolean).values();
    const readInTurn = async () => {
      for (const bbl of queue) {
        const detail = await readDetail(bbl, request.signal);
        if (request.signal.aborted) return;
        setDetails((last) => new Map(last).set(bbl, detail));
      }
    };
    for (let reader = 0; reader < MOST_AT_ONCE; reader += 1) readInTurn().catch(console.error);
    return () => request.abort();
  }, [wantedKey, attempt]);

  const hasFailed = bbls.some((bbl) => details.get(bbl) === "failed");
  const retry = useCallback(() => {
    setDetails((last) => new Map([...last].filter(([, detail]) => detail !== "failed")));
    setAttempt((count) => count + 1);
  }, []);
  return { details, hasFailed, retry };
}
