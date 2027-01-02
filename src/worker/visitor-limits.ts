import { jsonResponse } from "./api/http";

/** The counters in `wrangler.jsonc`. Each counts one visitor at one Cloudflare location, and roughly. */
export interface LimitEnv {
  PAGE_LIMIT?: RateLimit;
  LIST_LIMIT?: RateLimit;
  DETAIL_LIMIT?: RateLimit;
  MAP_LIMIT?: RateLimit;
  OUTSIDER_LIMIT?: RateLimit;
}

/** One page of a list in the app. A request for more rows counts as that many pages. */
const ROWS_PER_COUNT = 50;
/** A script reads rows and nothing else, so they weigh more there. */
const ROWS_PER_OUTSIDER_COUNT = 10;
/** More than any list gives. The counter fails on a number without end, and a request that it cannot count goes through. */
const MOST_ROWS = 500;
const LIST_PATHS = new Set(["/api/buildings", "/api/affordable", "/api/listings/area", "/api/transit"]);
/** The time each counter covers in `wrangler.jsonc`. */
const WAIT_SECONDS = 60;
/** Mail services press "Unsubscribe" from their own servers, many people to one address. */
const STOP_EMAILS_PATH = "/api/email/stop";
const DETAIL_PATH = /^\/(api\/)?(buildings|managers)\/./;

/**
 * Browsers say by themselves whether one of our own pages asks. A script can claim the same, so this sorts requests and
 * protects nothing by itself.
 */
function comesFromOurPages(request: Request, url: URL): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin";
  // Safari before 16.4 does not send it.
  return request.headers.get("referer")?.startsWith(`${url.origin}/`) ?? false;
}

/** One home holds a whole block of IPv6 addresses, so the first half of the address stands for the visitor. */
export function visitorOf(address: string): string {
  if (!address.includes(":")) return address;
  const [head = "", tail] = address.split("::");
  const groups = head.split(":").filter(Boolean);
  // "::" stands for as many zeros as the address needs.
  if (tail !== undefined) groups.push(...Array<string>(4).fill("0"));
  return groups.slice(0, 4).join(":");
}

const isThisComputer = (address: string) => address === "127.0.0.1" || address === "::1";

/** What a request weighs. Only a list weighs more than one. */
function weightOf({ pathname, searchParams }: URL, rowsPerCount: number): number {
  if (!LIST_PATHS.has(pathname)) return 1;
  const rows = Number(searchParams.get("limit")) || ROWS_PER_COUNT;
  return Math.max(1, Math.ceil(Math.min(rows, MOST_ROWS) / rowsPerCount));
}

function counterFor(request: Request, url: URL): { counter: keyof LimitEnv; weight: number } {
  const { pathname } = url;
  if (pathname.startsWith("/map/")) return { counter: "MAP_LIMIT", weight: 1 };
  if (pathname === STOP_EMAILS_PATH) return { counter: "PAGE_LIMIT", weight: 1 };
  const isData = pathname.startsWith("/api/");
  if (isData && !comesFromOurPages(request, url)) {
    return { counter: "OUTSIDER_LIMIT", weight: weightOf(url, ROWS_PER_OUTSIDER_COUNT) };
  }
  if (DETAIL_PATH.test(pathname)) return { counter: "DETAIL_LIMIT", weight: 1 };
  if (isData) return { counter: "LIST_LIMIT", weight: weightOf(url, ROWS_PER_COUNT) };
  return { counter: "PAGE_LIMIT", weight: 1 };
}

function tooManyRequests(isData: boolean): Response {
  const headers = { "retry-after": String(WAIT_SECONDS) };
  const error = "Too many requests. Wait a minute, then try again.";
  if (isData) return jsonResponse({ error }, { status: 429, headers });
  return new Response(error, { status: 429, headers: { ...headers, "cache-control": "no-store" } });
}

/** Answers 429 to a visitor who asks for more than a person can read. `null` lets the request through. */
export async function refuseTooMany(request: Request, env: LimitEnv): Promise<Response | null> {
  const address = request.headers.get("cf-connecting-ip");
  // Cloudflare sets the header on every request that comes over the internet.
  if (!address || isThisComputer(address)) return null;
  const url = new URL(request.url);
  const { counter, weight } = counterFor(request, url);
  try {
    const outcome = await env[counter]?.limit({ key: visitorOf(address), delta: weight });
    if (outcome?.success === false) return tooManyRequests(url.pathname.startsWith("/api/"));
  } catch (error) {
    // The site matters more than the count.
    console.error(`Could not count a request with ${counter}`, error);
  }
  return null;
}
