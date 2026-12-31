const SOCRATA_PAGE_SIZE = 50_000;
const DEFAULT_SOCRATA_MAX_PAGES = 100;

/**
 * Downloads every row that a query on NYC Open Data (Socrata) matches, page by page.
 * Each page starts after the last row ID of the page before. Skipping rows with $offset instead gets slower with
 * depth: past two million rows, one page takes over 50 seconds.
 */
export async function fetchSocrataBatches(endpoint, { $select, $where }, options = {}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const pageSize = options.pageSize ?? SOCRATA_PAGE_SIZE;
  const maxPages = options.maxPages ?? DEFAULT_SOCRATA_MAX_PAGES;
  const rows = [];
  let lastRowId = null;

  for (let page = 1; page <= maxPages; page += 1) {
    const conditions = [];
    if ($where) conditions.push(`(${$where})`);
    if (lastRowId) conditions.push(`:id > '${lastRowId}'`);

    const url = new URL(endpoint);
    url.searchParams.set("$select", `:id,${$select}`);
    if (conditions.length > 0) url.searchParams.set("$where", conditions.join(" AND "));
    url.searchParams.set("$order", ":id");
    url.searchParams.set("$limit", String(pageSize));

    const res = await fetchImpl(url.toString());
    if (!res.ok) {
      // The body names the cause, such as a column that does not exist.
      const reason = (await res.text()).slice(0, 300);
      throw new Error(`Socrata HTTP ${res.status} for ${endpoint} (page ${page}): ${reason}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch)) throw new Error(`Socrata sent no list of rows for ${endpoint} (page ${page})`);
    rows.push(...batch);
    if (batch.length < pageSize) return rows;
    lastRowId = batch.at(-1)[":id"];
  }

  throw new Error(`Socrata pagination hit maxPages (${maxPages}) for ${endpoint}; raise maxPages to avoid truncation`);
}
