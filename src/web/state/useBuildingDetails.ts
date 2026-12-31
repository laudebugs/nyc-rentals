import { useCallback, useEffect, useState } from "react";
import type { BuildingDetailResponse } from "../../shared/types";

/** A long list would otherwise ask the API for every building at the same moment. */
const MOST_AT_ONCE = 4;

/** Null for a building that did not load. A building that is still on its way is not in the map. */
export type DetailsByBbl = ReadonlyMap<string, BuildingDetailResponse | null>;

async function readDetail(bbl: string, signal: AbortSignal): Promise<BuildingDetailResponse | null> {
  try {
    const response = await fetch(`/api/buildings/${bbl}`, { signal });
    if (!response.ok) throw new Error(`Building ${bbl} answered ${response.status}`);
    return (await response.json()) as BuildingDetailResponse;
  } catch (error) {
    if (!signal.aborted) console.error("Could not read a saved building", error);
    return null;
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

  const hasFailed = bbls.some((bbl) => details.get(bbl) === null);
  const retry = useCallback(() => {
    setDetails((last) => new Map([...last].filter(([, detail]) => detail !== null)));
    setAttempt((count) => count + 1);
  }, []);
  return { details, hasFailed, retry };
}
