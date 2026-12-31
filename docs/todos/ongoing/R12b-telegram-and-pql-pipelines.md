# R12b: Add Telegram channel and HPD official list Cloudflare Cron pipelines

| Field | Value |
|---|---|
| ID | `R12b` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D10, D11, D12 |
| Depends on | R12a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r12b-telegram-and-pql-pipelines` |
| PR title | `feat(ingest): add telegram channel and hpd list pipelines` |
| Size | M |
| PR | — |

## Goal

Refresh three public Telegram rental channels daily and HPD's two official firm lists monthly on Cloudflare Workers Cron, ported from the verified `round-2` recipes. Income-restricted re-rental alerts also land in `affordable_pathways`, so a later change can show them beside the lotteries.

## Context

- `~/git/research/nyc-rentals/round-2/recipes/telegram-{rerentalalert,brokeririna,aptforrentny}.js` read each channel's public preview at `https://t.me/s/<channel>`, three pages deep.
- `~/git/research/nyc-rentals/round-2/recipes/hpd-official-lists.js` reads the Mitchell-Lama manager list (30 firms) and the Marketing Agent PQL (87 firms). Seven PQL firms that published no contacts at harvest now publish them.
- `scripts/ingest/ingest_enrichment.mjs` (`transformAffordableManager`) sets the keys and columns of the firm rows, and never stores a person's own mailbox.

## Scope

**In scope:**
- `migrations/0012_telegram_and_pql_pipelines.sql`: seed `telegram-rerentalalert`, `telegram-brokeririna`, `telegram-aptforrentny` (daily) and `hpd-official-lists` (monthly).
- `src/worker/ingest/listing-sync.ts`: one shared listing upsert for every listing source, with `date_listed`, `lister_contact`, `lister_role`, `move_out_date` and the availability tier. `syncOperatorListings` now calls it.
- `src/worker/ingest/html-text.ts`, `telegram-utils.ts`, `telegram.ts`, `telegram-brokers.ts`, `hpd-official-lists.ts`: the parsers and handlers.
- `src/worker/ingest/pipelines.ts`: register the four handlers.

**Out of scope:**
- Showing re-rental alerts on `/affordable` and lifecycle UI (`R12d`); classifieds (`R12c`).

## Target files

| File | Change |
|---|---|
| `migrations/0012_telegram_and_pql_pipelines.sql` | (new) seed four pipelines |
| `src/worker/ingest/listing-sync.ts` | (new) shared listing upsert and lifecycle |
| `src/worker/ingest/operator-utils.ts` | (edit) operators sync through `listing-sync.ts` |
| `src/worker/ingest/html-text.ts` | (new) HTML entity and text helpers |
| `src/worker/ingest/telegram-utils.ts` | (new) Telegram preview reader |
| `src/worker/ingest/telegram.ts` | (new) @ReRentalAlert handler |
| `src/worker/ingest/telegram-brokers.ts` | (new) @BrokerIrina and @aptforrentNY handlers |
| `src/worker/ingest/hpd-official-lists.ts` | (new) HPD firm list handler |
| `src/worker/ingest/pipelines.ts` | (edit) register handlers |
| `test/worker/telegram-fixtures.ts`, `test/worker/telegram-and-pql.test.ts` | (new) fixtures and tests |
| `test/worker/admin-ingest.test.ts` | (edit) 16 pipelines |

## Steps

- [ ] Add the shared listing sync and move the operators onto it.
- [ ] Add the Telegram and HPD list handlers, the migration and the registrations.
- [ ] Add tests and run `make check` and `make test`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Photo-only Telegram post | Skipped |
| Multi-unit re-rental post with unit bullets | One listing with no rent or beds; the pathway holds the rent range and sizes |
| Re-rental post "On hold at the source" | Pathway `open_now = 0`, `waiting_list = 1` |
| Location "The Hana AKA 45-1 215th Place" | Building name "The Hana", address "45-1 215th Place" |
| Re-rental alert no longer on the channel's recent pages | Pathway closed |
| Telegram post at 02:30 UTC | `date_listed` is the day before, in New York |
| HPD firm email from a person's own mailbox | `apply_email` is NULL |
| nyc.gov fails | Retried once on `www1.nyc.gov` |

## Acceptance criteria

- The four pipelines run from Cron and from `/admin` without `Illegal invocation`.
- HPD firm rows keep the importer's `pathway_id`, so a run updates them instead of adding copies.

## Tests

- `test/worker/telegram-and-pql.test.ts`: the three channel parsers, alert closure, HPD list keys and privacy, the mirror retry and a dry run.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (D12 and the order of work).

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
