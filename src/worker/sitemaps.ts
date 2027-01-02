import { SITE_URL } from "../shared/site";
import { slugifyManagerName } from "./api/query-helpers";

const PAGES = ["/", "/affordable", "/managers", "/terms", "/privacy"];
const BOROUGHS_BY_SLUG: Readonly<Record<string, string>> = {
  manhattan: "Manhattan",
  bronx: "Bronx",
  brooklyn: "Brooklyn",
  queens: "Queens",
  "staten-island": "Staten Island",
};
/** The most addresses that search engines take from one file. */
const MOST_ADDRESSES = 50_000;
/** Smaller buildings get a line only when they have a home to rent or an affordable program. */
const FEWEST_HOMES = 6;

function xmlResponse(root: "urlset" | "sitemapindex", item: "url" | "sitemap", paths: readonly string[]): Response {
  const items = paths.map((path) => `<${item}><loc>${SITE_URL}${path}</loc></${item}>`).join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items}\n</${root}>\n`;
  return new Response(xml, {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=86400" },
  });
}

async function managerPaths(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT entity_name FROM entity_application_policies ORDER BY entity_name")
    .all<{ entity_name: string }>();
  return results.map(({ entity_name }) => `/managers/${slugifyManagerName(entity_name)}`);
}

async function buildingPaths(db: D1Database, borough: string): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT bbl FROM buildings
       WHERE borough = ? AND address IS NOT NULL
         AND (units_res >= ? OR active_listing_count > 0 OR bbl IN (SELECT bbl FROM affordable_pathways))
       ORDER BY units_res DESC LIMIT ?`,
    )
    .bind(borough, FEWEST_HOMES, MOST_ADDRESSES)
    .all<{ bbl: string }>();
  return results.map(({ bbl }) => `/buildings/${bbl}`);
}

async function answerSitemap(pathname: string, db: D1Database): Promise<Response> {
  if (pathname === "/sitemap.xml") {
    const files = ["pages", ...Object.keys(BOROUGHS_BY_SLUG).map((slug) => `buildings-${slug}`)];
    return xmlResponse(
      "sitemapindex",
      "sitemap",
      files.map((name) => `/sitemaps/${name}.xml`),
    );
  }
  if (pathname === "/sitemaps/pages.xml") {
    return xmlResponse("urlset", "url", [...PAGES, ...(await managerPaths(db))]);
  }
  const slug = /^\/sitemaps\/buildings-([a-z-]+)\.xml$/.exec(pathname)?.[1];
  const borough = slug === undefined ? undefined : BOROUGHS_BY_SLUG[slug];
  if (!borough) return new Response("Not found", { status: 404 });
  return xmlResponse("urlset", "url", await buildingPaths(db, borough));
}

/** Lists the site's pages for search engines. Returns `null` for any other address. */
export function handleSitemapRoute(request: Request, env: { DB: D1Database }): Promise<Response> | null {
  const { pathname } = new URL(request.url);
  if (pathname !== "/sitemap.xml" && !pathname.startsWith("/sitemaps/")) return null;
  return answerSitemap(pathname, env.DB).catch((error: unknown) => {
    console.error(`Could not write ${pathname}`, error);
    // A search engine keeps the last list it read, and comes back later.
    return new Response("Try again later", { status: 503, headers: { "cache-control": "no-store" } });
  });
}
