import { useCallback, useEffect, useRef, useState } from "react";

interface JsonState<Data> {
  /** The last answer. It stays while the next one is on its way, so the page does not go blank. */
  data: Data | null;
  /** The address that last answered or failed. */
  settledAddress: string | null;
  hasFailed: boolean;
  /** The API answered that it holds no such thing, so asking again is no use. */
  isMissing: boolean;
}

import { fetchWhenAllowed } from "./fetch-when-allowed";

/** An answer that came with the page, so the browser does not ask for it again. */
export interface FirstAnswer<Data> {
  /** The same text as the address given to `useJson`. With any other, the browser asks again. */
  address: string;
  data: Data;
}

/**
 * Reads JSON from the app's own API. A new address drops the request before it, so a slow old answer never replaces a
 * newer one. `null` reads nothing yet. While `isLoading` is false, `data` belongs to `address`.
 */
export function useJson<Data>(address: string | null, firstAnswer: FirstAnswer<Data> | null = null) {
  const usableFirst = firstAnswer?.address === address ? firstAnswer : null;
  const [state, setState] = useState<JsonState<Data>>({
    data: usableFirst?.data ?? null,
    settledAddress: usableFirst?.address ?? null,
    hasFailed: false,
    isMissing: false,
  });
  const [attempt, setAttempt] = useState(0);
  // The address whose answer came with the page. It is not asked for until it changes or the person retries.
  const firstAddressRef = useRef(usableFirst?.address ?? null);
  const retry = useCallback(() => {
    firstAddressRef.current = null;
    setState((last) => ({ ...last, settledAddress: null }));
    setAttempt((count) => count + 1);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new attempt reads the same address again.
  useEffect(() => {
    if (address === null || address === firstAddressRef.current) return undefined;
    firstAddressRef.current = null;
    const request = new AbortController();
    fetchWhenAllowed(address, request.signal)
      .then(async (response) => {
        if (response.status === 404) {
          setState((last) => ({ ...last, settledAddress: address, hasFailed: true, isMissing: true }));
          return;
        }
        if (!response.ok) throw new Error(`${address} answered ${response.status}`);
        const data = (await response.json()) as Data;
        if (!request.signal.aborted) setState({ data, settledAddress: address, hasFailed: false, isMissing: false });
      })
      .catch((error: unknown) => {
        if (request.signal.aborted) return;
        console.error("Could not read from the API", error);
        setState((last) => ({ ...last, settledAddress: address, hasFailed: true, isMissing: false }));
      });
    return () => request.abort();
  }, [address, attempt]);

  const isLoading = address === null || state.settledAddress !== address;
  return {
    data: state.data,
    isLoading,
    hasFailed: !isLoading && state.hasFailed,
    isMissing: !isLoading && state.isMissing,
    retry,
  };
}
