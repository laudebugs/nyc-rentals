# S2: Let search engines find every building and manager

| Field | Value |
|---|---|
| ID | `S2` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), section 5 |
| Depends on | R7a, R11 |
| ADRs | [0003](../../decisions/0003-data-scope-and-privacy.md) |
| Branch | `feat/s2-search-engines` |
| PR title | `feat(web): give buildings and managers pages that search can find` |
| Size | L |
| PR | — |

## Goal

Someone who searches for a New York address, a manager or an affordable home finds this site, and a shared link shows what it leads to.

## Context

- A building had no address of its own. It opened only inside the map page.
- The HTML from the server held a loading message instead of the content, and no page had a description.
- The live site has no `robots.txt` in the code. Cloudflare serves one that allows search and refuses crawlers that train AI models, and it puts that text before ours.

## Scope

**In scope:**
- A page for each building at `/buildings/<lot number>`.
- The content of building, manager and affordable pages in the first HTML.
- Titles, descriptions, one main address for each page, link previews, and data in the words of schema.org.
- `robots.txt`, sitemaps, and a page for wrong links.

**Out of scope:**
- Request limits (`S3`).
- Pages for neighborhoods.
- Sitemap lines for buildings with fewer than 6 homes, no listing and no affordable program. Their pages work and can be found, but hold too little to offer to search engines by the hundred thousand.

## Target files

| File | Change |
|---|---|
| `src/web/seo/` | (new) heads, descriptions, structured data, and the rule about private names |
| `src/web/lib/read-page-data.ts`, `src/worker/page-api.ts` | (new) read the API while the server draws a page |
| `src/worker/sitemaps.ts`, `public/robots.txt` | (new) what search engines may read, and where |
| `src/routes/buildings/$bbl.tsx`, `src/web/pages/BuildingPage.tsx` | (new) the page of a building |
| `src/web/components/BuildingDetails.tsx` | (new) moved out of `BuildingDrawer.tsx`, for both places |

## Steps

- [ ] Add the building page and put page content in the first HTML.
- [ ] Add heads, structured data, the share image, `robots.txt` and sitemaps.
- [ ] Test, review and record.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A building or manager we do not have | Status 404, a page that says so, and no place in search results |
| The database fails while the server draws a page | Status 503, and the browser asks again |
| An owner's name that may be a person's | It is not on the building's page |
| A listing's agent | Their name and phone number are not on the building's page |
| A filtered view of a page | Its main address has no filters |

## Acceptance criteria

- The HTML of a building page holds its address, size, trains and manager without any script.
- Each public page has its own title and description.
- No sitemap file holds more than 50,000 addresses.

## Tests

- Unit tests for heads, descriptions, private names and sitemaps.
- A browser test from the building's details to its own page.

## Verification

```sh
make check
```

## Definition of done

- [ ] All checks pass, both reviews are done, and the record below is filled in.

## Implementation Record

Not started.
