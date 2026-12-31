# S3: Limit how fast one visitor can read the data

| Field | Value |
|---|---|
| ID | `S3` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), section 5 |
| Depends on | S2 |
| ADRs | [0002](../../decisions/0002-all-cloudflare-tanstack-start-stack.md) |
| Branch | `feat/s3-rate-limits` |
| PR title | `feat(worker): limit how fast one visitor can read the data` |
| Size | M |
| PR | [laudebugs/nyc-rentals#43](https://github.com/laudebugs/nyc-rentals/pull/43) |

## Goal

A script that copies the data gets slowed down, while people and search engines notice nothing. A script that imitates a browser can still read the short lists within minutes, and the full details of every building in about 32 hours. Stopping that takes Cloudflare's bot settings or accounts.

## Context

- The API had no limit. A list gave 200 buildings at a time, to any depth, so 864 requests read all 172,630 buildings.
- Cloudflare's [rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) counts in the Worker, for 10 or 60 seconds. It is approximate, and each Cloudflare location counts apart.
- Cloudflare advises against visitor addresses as keys, because many people can share one. Visitors have no accounts here, so the address is all there is. The limits are generous for that reason.

## Scope

**In scope:**
- Counters for pages, lists, details, map files, and data asked for from outside the app's own pages.
- A limit on how deep a list goes.
- Security headers, and a header that keeps the API out of search results.

**Out of scope:**
- Cloudflare's bot settings for the domain. They change the account, so the owner decides.
- API keys.

## Target files

| File | Change |
|---|---|
| `src/worker/visitor-limits.ts`, `wrangler.jsonc` | (new, edit) the counters and what counts where |
| `src/worker/response-headers.ts` | (new) headers on every answer |
| `src/web/lib/fetch-when-allowed.ts` | (new) the app waits and asks again |
| `src/worker/api/http.ts` | (edit) the deepest row of a list |

## Steps

- [x] Add the counters, the headers and the deepest row.
- [x] Make the app wait when it is told to.
- [x] Test, review and record.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Two people behind one IPv6 home connection | They count as one visitor |
| A counter that fails or is not set up | The request goes through |
| A saved list with more buildings than the limit | The page waits, then loads the rest |
| A link to a list page past the last allowed one | The first page |

## Acceptance criteria

- A flood of requests gets status 429 with `retry-after`.
- Ordinary use of every page stays below the limits.

## Tests

- Unit tests for each counter, the headers and the wait.
- A flood against a local server.

## Verification

```sh
make check
```

## Definition of done

- [x] All checks pass, both reviews are done, and the record below is filled in.

## Implementation Record

**Built 2026-12-31.** The limits for one visitor in one minute, at one Cloudflare location:

| What | Limit |
|---|---|
| Pages | 120 |
| Lists, for each 50 rows | 300 |
| Details of a building or manager | 90 |
| Map files | 1,500 |
| Data asked for from outside the app's pages | 20, with one count for each 10 rows |

- A list starts at row 5,000 at the furthest.
- The app waits as long as it is told, asks again, and shows a notice meanwhile.
- Every answer carries security headers. The API tells search engines to leave it out.

**Decisions.**

- A counter that fails lets the request through, because the site matters more than the count.
- The limits slow a copier down and cannot stop one. The header that names the asking page can be faked, and a new address gets new counters. See the goal for the times.

**Reviews.** The bug review found that a row count without end switched the limits off. That and its other findings were fixed. The readability review's six findings on this change were fixed too.

**Tested.** Unit tests, all browser tests, and a flood against a local server: 30 requests for details from outside gave 20 answers and 10 refusals. The trick with the row count gave the same.

**Not tested.** Cloudflare's own counters, which are approximate, can only be seen on the live site.
