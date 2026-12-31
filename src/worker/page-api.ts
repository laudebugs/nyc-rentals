import { env } from "cloudflare:workers";
import { setResponseStatus } from "@tanstack/react-start/server";
import { SITE_URL } from "../shared/site";
import { type ApiEnv, handleApiRoute } from "./api-router";

/** Answers an API address for a page that the server is drawing. */
export async function answerPage(address: string): Promise<Response> {
  try {
    const response = await handleApiRoute(new Request(new URL(address, SITE_URL)), env as unknown as ApiEnv);
    if (!response) throw new Error(`${address} is not an API address`);
    if (response.status >= 500) throw new Error(`${address} answered ${response.status}`);
    return response;
  } catch (error) {
    // A search engine comes back later for a page with this status, instead of keeping an empty one.
    setResponseStatus(503);
    throw error;
  }
}
