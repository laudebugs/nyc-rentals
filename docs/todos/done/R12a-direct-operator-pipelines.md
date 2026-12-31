# R12a: Add five direct-operator Cloudflare Cron ingestion pipelines

| Field | Value |
|---|---|
| ID | `R12a` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D10, D12 |
| Depends on | R9a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r12a-operator-pipelines` |
| PR title | `feat(ingest): add five direct-operator cloudflare cron pipelines` |
| Size | M |
| PR | #39 |

## Goal

Run daily Cloudflare Workers Cron refreshes for five direct no-fee NYC residential operators ported from the verified `round-2` recipes, syncing `operator-confirmed` availability and lifecycle episodes into D1.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D12 runs incremental public-API refreshes on Cloudflare Workers Cron Triggers and surfaces them on `/admin`.
- `src/worker/ingest/listing-lifecycle.ts` tracks `first_seen`, `last_seen`, `off_market_date`, and `listing_episodes` across full-pass reads.

## Scope

**In scope:**
- `migrations/0011_operator_pipelines.sql`: seed `avalonbay-communities`, `rockrose`, `related-rentals`, `stonehenge-nyc`, and `udr` into `ingestion_pipelines` (daily cadence).
- `src/worker/ingest/operator-utils.ts`: shared HTML/JSON-LD/balanced-JSON extraction helpers and `syncOperatorListings` using `listing-lifecycle.ts`.
- `src/worker/ingest/operators.ts`: Worker-safe `PipelineHandler` implementations for all five direct operators using `StandaloneFetch` and `fetchHtml`.
- `src/worker/ingest/pipelines.ts`: register all five handlers in `PIPELINE_HANDLERS`.
- `test/worker/operator-pipelines.test.ts`: SQLite + strict-fetch tests covering all five parsers, full-pass off-market transitions, partial-pass preservation, dry runs, and drop-guard safety.

**Out of scope:**
- Telegram channels (`R12b`), classifieds (`R12c`), and UI filter changes (`R12d`).

## Target files

| File | Change |
|---|---|
| `migrations/0011_operator_pipelines.sql` | (new) seed five direct-operator pipelines |
| `src/worker/ingest/operator-utils.ts` | (new) shared parsing and lifecycle sync helpers |
| `src/worker/ingest/operators.ts` | (new) five direct-operator pipeline handlers |
| `src/worker/ingest/pipelines.ts` | (edit) register the five handlers |
| `test/worker/operator-fixtures.ts` | (new) mocked HTML/JSON-LD operator responses |
| `test/worker/operator-pipelines.test.ts` | (new) parser and D1 lifecycle integration tests |

## Steps

- [x] Add `migrations/0011_operator_pipelines.sql` and `src/worker/ingest/operator-utils.ts`.
- [x] Implement the five operator handlers in `src/worker/ingest/operators.ts` and register them in `pipelines.ts`.
- [x] Add tests in `test/worker/operator-pipelines.test.ts` and verify `make check` + `vitest`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| AvalonBay non-NYC ZIP (e.g., Yonkers `10701`) | Filtered out; only NYC ZIP prefixes (`100`–`104`, `110`–`114`, `116`) stored |
| Full-pass operator drops a previously active unit | Marks missing unit `off-market` with `off_market_date = today` |
| Partial-pass operator (`stonehenge-nyc`, `udr`) | Upserts observed units without closing unseen listings |
| Upstream suddenly returns fewer than half of active listings | `assertMostStillListed` fails the run without closing active listings |

## Acceptance criteria

- All five direct-operator pipelines run via Cron and `/admin` (`Run now` / `Dry run`) using `StandaloneFetch` without `Illegal invocation`.
- Upserted listings carry `availability_tier = 'operator-confirmed'`, normalized borough/ZIP, and forward-dated `available_date` when present.

## Tests

- Vitest suite verifying all five parsers (balanced JSON, JSON-LD, MM/DD dates), dry-run safety, full-pass off-market transitions, partial-pass preservation, and drop-guard aborts.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (note direct-operator pipelines under D12).

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- Added `migrations/0011_operator_pipelines.sql` seeding five daily direct-operator pipelines (`avalonbay-communities`, `rockrose`, `related-rentals`, `stonehenge-nyc`, `udr`).
- Added `src/worker/ingest/operator-utils.ts` and `src/worker/ingest/operators.ts` wired through `StandaloneFetch`, `fetchHtml`, and `listing-lifecycle.ts` (`closeMissing: true` for full-pass AvalonBay/Rockrose/Related; `closeMissing: false` for partial-pass Stonehenge/UDR).
- Registered all five handlers in `src/worker/ingest/pipelines.ts` and added 6 integration/unit tests in `test/worker/operator-pipelines.test.ts` + `test/worker/operator-fixtures.ts`.
- Addressed all Standards, Readability, and Writing review findings: split `syncOperatorListings` and `matchOperatorFixtureResponse` under 100 lines, added `parseSqft` and `parseLeadingNumber`, fixed `safeAbsoluteUrl` lookalike-host check, fixed `nextOccurrenceMmDd` backward year-boundary wrap and empty `zipHint` fallback, tightened SQL descriptions and D12 prose, and added dry-run + drop-guard tests.
