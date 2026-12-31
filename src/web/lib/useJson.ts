import { useCallback, useEffect, useState } from "react";

interface JsonState<Data> {
  /** The last answer. It stays while the next one is on its way, so the page does not go blank. */
  data: Data | null;
  /** The address that last answered or failed. */
  settledAddress: string | null;
  hasFailed: boolean;
}

/**
 * Reads JSON from the app's own API. A new address drops the request before it, so a slow old answer never replaces a
 * newer one. `null` reads nothing yet. While `isLoading` is false, `data` belongs to `address`.
 */
export function useJson<Data>(address: string | null) {
  const [state, setState] = useState<JsonState<Data>>({ data: null, settledAddress: null, hasFailed: false });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setState((last) => ({ ...last, settledAddress: null }));
    setAttempt((count) => count + 1);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt reads the same address again.
  useEffect(() => {
    if (address === null) return undefined;
    const request = new AbortController();
    fetch(address, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`${address} answered ${response.status}`);
        const data = (await response.json()) as Data;
        if (!request.signal.aborted) setState({ data, settledAddress: address, hasFailed: false });
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) return;
        console.error("Could not read from the API", error);
        setState((last) => ({ ...last, settledAddress: address, hasFailed: true }));
      });
    return () => request.abort();
  }, [address, attempt]);

  const isLoading = address === null || state.settledAddress !== address;
  return { data: state.data, isLoading, hasFailed: !isLoading && state.hasFailed, retry };
}
