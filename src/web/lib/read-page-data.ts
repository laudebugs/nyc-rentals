import { notFound } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { fetchWhenAllowed } from "./fetch-when-allowed";
import type { FirstAnswer } from "./useJson";

/** Keeps a list from being read again each time a filter changes the address. The filtered list is another answer. */
export const LIST_KEPT_MS = 5 * 60_000;

/** The server answers from its own code. A request to its own address would go out to the network and come back. */
const askApi = createIsomorphicFn()
  .server(async (address: string) => {
    const { answerApiForPage } = await import("../../worker/page-api");
    return answerApiForPage(address);
  })
  .client((address: string) => fetchWhenAllowed(address));

/**
 * Reads what a page is about before it is drawn, so that its title and words are in the HTML that search engines read.
 * `null` means the API failed. `useJson` then asks again in the browser, and shows the error if that fails too.
 * For something that does not exist it throws the router's `notFound`, which shows `NotFoundPage`.
 */
export async function readPageData<Data>(address: string): Promise<FirstAnswer<Data> | null> {
  let response: Response;
  try {
    response = await askApi(address);
  } catch (error) {
    console.error(`Could not read ${address} for the page`, error);
    return null;
  }
  // The API answers 400 to a building number of the wrong shape.
  if (response.status === 404 || response.status === 400) throw notFound();
  if (!response.ok) return null;
  return { address, data: (await response.json()) as Data };
}
