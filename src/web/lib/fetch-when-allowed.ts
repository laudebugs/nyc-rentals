const LONGEST_WAIT_SECONDS = 60;

function wait(seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, seconds * 1000);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

/** Reads from the app's own API. Told that it asks too often, it waits as long as the answer says and asks once more. */
export async function fetchWhenAllowed(address: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(address, { signal });
  if (response.status !== 429) return response;
  const seconds = Number(response.headers.get("retry-after")) || LONGEST_WAIT_SECONDS;
  await wait(Math.min(seconds, LONGEST_WAIT_SECONDS), signal);
  return fetch(address, { signal });
}
