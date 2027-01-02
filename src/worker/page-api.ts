import { env } from "cloudflare:workers";
import { setResponseStatus } from "@tanstack/react-start/server";
import { SITE_URL } from "../shared/site";
import { type ApiEnv, handleApiRoute } from "./api-router";

/** `Env` in `src/server.ts` describes the same bindings, which `cloudflare:workers` leaves without a type. */
const bindings = env as unknown as ApiEnv & { WEB_ANALYTICS_TOKEN?: string };

/** Names our site to Cloudflare Web Analytics. It stands in every page, so it is no secret. Without it we count no visits. */
export const readAnalyticsToken = (): string | null => bindings.WEB_ANALYTICS_TOKEN || null;

/**
 * Answers an API address for a page that the server is drawing. When that fails it throws, and gives the page itself the
 * status 503.
 */
export async function answerApiForPage(address: string): Promise<Response> {
  try {
    const response = await handleApiRoute(new Request(new URL(address, SITE_URL)), bindings);
    if (!response) throw new Error(`${address} is not an API address`);
    if (response.status >= 500) throw new Error(`${address} answered ${response.status}`);
    return response;
  } catch (error) {
    // A search engine comes back later for a page with this status, instead of keeping an empty one.
    setResponseStatus(503);
    throw error;
  }
}
