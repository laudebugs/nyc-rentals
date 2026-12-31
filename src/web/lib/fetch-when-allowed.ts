import { useSyncExternalStore } from "react";

const LONGEST_WAIT_SECONDS = 60;

let waitingCount = 0;
const listeners = new Set<() => void>();

function changeWaiting(change: 1 | -1) {
  waitingCount += change;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether something on the page waits because this visitor asked for too much at once. */
export const useIsHeldBack = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => waitingCount > 0,
    () => false,
  );

function wait(seconds: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, seconds * 1000);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Reads from the app's own API. Told that it asks too often, it waits as long as the answer says and asks once more. */
export async function fetchWhenAllowed(address: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(address, { signal });
  if (response.status !== 429) return response;
  const seconds = Number(response.headers.get("retry-after")) || LONGEST_WAIT_SECONDS;
  changeWaiting(1);
  try {
    await wait(Math.min(seconds, LONGEST_WAIT_SECONDS), signal);
  } finally {
    changeWaiting(-1);
  }
  return fetch(address, { signal });
}
