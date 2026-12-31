const SOCRATA_PAGE_SIZE = 50_000;
const DEFAULT_SOCRATA_MAX_PAGES = 100;

/** Downloads every row that a query on NYC Open Data (Socrata) matches, page by page. */
export async function fetchSocrataBatches(endpoint, queryParams, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const pageSize = options.pageSize ?? SOCRATA_PAGE_SIZE;
  const maxPages = options.maxPages ?? DEFAULT_SOCRATA_MAX_PAGES;
  const rows = [];

  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(endpoint);
    for (const [key, val] of Object.entries(queryParams)) {
      url.searchParams.set(key, String(val));
    }
    if (!url.searchParams.has("$order")) {
      url.searchParams.set("$order", ":id");
    }
    url.searchParams.set("$limit", String(pageSize));
    url.searchParams.set("$offset", String(page * pageSize));

    const res = await fetchImpl(url.toString());
    if (!res.ok) {
      // The body names the cause, such as a column that does not exist.
      const reason = (await res.text()).slice(0, 300);
      throw new Error(`Socrata HTTP ${res.status} for ${endpoint} (offset ${page * pageSize}): ${reason}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) return rows;
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
  }

  throw new Error(`Socrata pagination hit maxPages (${maxPages}) for ${endpoint}; raise maxPages to avoid truncation`);
}
