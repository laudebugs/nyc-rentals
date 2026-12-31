# S3: Limit how fast one visitor can read the data

| Field | Value |
|---|---|
| ID | `S3` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), section 5 |
| Depends on | S2 |
| ADRs | [0002](../../decisions/0002-all-cloudflare-tanstack-start-stack.md) |
| Branch | `feat/s3-rate-limits` |
| PR title | `feat(worker): limit how fast one visitor can read the data` |
| Size | M |
| PR | — |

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

- [ ] Add the counters, the headers and the deepest row.
- [ ] Make the app wait when it is told to.
- [ ] Test, review and record.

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

- [ ] All checks pass, both reviews are done, and the record below is filled in.

## Implementation Record

Not started.
