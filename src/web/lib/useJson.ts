import { useCallback, useEffect, useState } from "react";

interface JsonState<Data> {
  /** The last answer. It stays while the next one is on its way, so the page does not go blank. */
  data: Data | null;
  isLoading: boolean;
  hasFailed: boolean;
}

/**
 * Reads JSON from the app's own API. A new address drops the request before it, so a slow old answer never replaces a
 * newer one. `null` reads nothing yet.
 */
export function useJson<Data>(address: string | null): JsonState<Data> & { retry: () => void } {
  const [state, setState] = useState<JsonState<Data>>({ data: null, isLoading: true, hasFailed: false });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt reads the same address again.
  useEffect(() => {
    if (address === null) return undefined;
    const request = new AbortController();
    setState((last) => ({ ...last, isLoading: true, hasFailed: false }));
    fetch(address, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${address} answered ${response.status}`);
        const data = (await response.json()) as Data;
        if (!request.signal.aborted) setState({ data, isLoading: false, hasFailed: false });
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) return;
        console.error("Could not read from the API", error);
        setState((last) => ({ ...last, isLoading: false, hasFailed: true }));
      });
    return () => request.abort();
  }, [address, attempt]);

  return { ...state, retry };
}
