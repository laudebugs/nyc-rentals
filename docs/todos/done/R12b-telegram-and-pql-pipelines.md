# R12b: Add Telegram channel and HPD firm list Cloudflare Cron pipelines

| Field | Value |
|---|---|
| ID | `R12b` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D10, D11, D12 |
| Depends on | R12a |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `feat/r12b-telegram-and-pql-pipelines` |
| PR title | `feat(ingest): add telegram channel and hpd list pipelines` |
| Size | M |
| PR | #42 |

## Goal

Refresh three public Telegram rental channels every day on Cloudflare Workers Cron. Also refresh HPD's Mitchell-Lama manager list and Marketing Agent Pre-Qualified List (PQL) every month. Together these are "the HPD firm lists" below. Income-restricted re-rental alerts also land in `affordable_pathways`, so a later change can show them beside the lotteries.

## Context

- `~/git/research/nyc-rentals/round-2/recipes/telegram-{rerentalalert,brokeririna,aptforrentny}.js` read each channel's public preview at `https://t.me/s/<channel>`, three pages deep.
- `~/git/research/nyc-rentals/round-2/recipes/hpd-official-lists.js` reads the HPD firm lists: 30 Mitchell-Lama managers and 87 PQL marketing agents. Seven PQL firms that published no contacts in the research snapshot of 2026-12-31 publish them now, so the imported rows are stale.
- `scripts/ingest/ingest_enrichment.mjs` (`transformAffordableManager`) sets the keys and columns of the firm rows, and never stores a person's own mailbox.

## Scope

**In scope:**
- `migrations/0012_telegram_and_pql_pipelines.sql`: seed `telegram-rerentalalert`, `telegram-brokeririna`, `telegram-aptforrentny` (daily) and `hpd-official-lists` (monthly).
- `src/worker/ingest/listing-sync.ts`: one shared listing upsert for every listing source, with `date_listed`, `lister_contact`, `lister_role`, `move_out_date` and the availability tier. `syncOperatorListings` now calls it.
- `src/worker/ingest/html-text.ts`, `telegram-utils.ts`, `telegram.ts`, `telegram-brokers.ts`, `hpd-official-lists.ts`: the parsers and handlers.
- `src/worker/ingest/pipelines.ts`: register the four handlers.

**Out of scope:**
- Showing re-rental alerts on `/affordable`, and the lifecycle UI (`R12d`). Classifieds (`R12c`).

## Target files

| File | Change |
|---|---|
| `migrations/0012_telegram_and_pql_pipelines.sql` | (new) seed four pipelines |
| `src/worker/ingest/listing-sync.ts` | (new) shared listing upsert, lifecycle and ZIP-to-borough lookup |
| `src/worker/ingest/operator-utils.ts`, `operators.ts` | (edit) operators sync through `listing-sync.ts` |
| `src/worker/ingest/html-text.ts` | (new) HTML entity and text helpers |
| `src/worker/ingest/telegram-utils.ts` | (new) Telegram preview reader and shared channel sync |
| `src/worker/ingest/telegram.ts` | (new) @ReRentalAlert handler |
| `src/worker/ingest/telegram-brokers.ts` | (new) @BrokerIrina and @aptforrentNY handlers |
| `src/worker/ingest/hpd-official-lists.ts` | (new) HPD firm list handler |
| `src/worker/ingest/pipelines.ts`, `pipeline-helpers.ts` | (edit) register handlers; export the context type |
| `test/worker/telegram-fixtures.ts`, `test/worker/telegram-and-pql.test.ts` | (new) fixtures and tests |
| `test/worker/sqlite-d1.ts`, `operator-pipelines.test.ts`, `admin-ingest.test.ts` | (edit) shared per-test database; 16 pipelines |

## Steps

- [x] Add the shared listing sync and move the operators onto it.
- [x] Add the Telegram and HPD firm list handlers, the migration and the registrations.
- [x] Add tests and run `make check` and `make test`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Photo-only Telegram post | Skipped |
| Multi-unit re-rental post with unit bullets | One listing with no rent or beds; the pathway holds the rent range and sizes |
| Re-rental post "On hold at the source" | Pathway `open_now = 0`, `waiting_list = 1` |
| Location "The Hana AKA 45-1 215th Place" | Building name "The Hana", address "45-1 215th Place" |
| Re-rental alert no longer on the channel's recent pages | Pathway and listing closed, but only after a complete read |
| A later preview page fails | Nothing is closed |
| Telegram post at 02:30 UTC | `date_listed` is the day before, in New York |
| HPD firm email list mixing a role mailbox and a person's mailbox | Only the role mailbox is stored |
| HPD answer with "Website:" on the address line | The website stays out of `address_raw` |
| nyc.gov fails | Retried once on `www1.nyc.gov` |

## Acceptance criteria

- The four pipelines run from Cron and from `/admin` without `Illegal invocation`, the error that Workers raise when `fetch` is called as a method of another object.
- HPD firm rows keep the importer's `pathway_id`, so a run updates them instead of adding copies.

## Tests

- `test/worker/telegram-and-pql.test.ts`: the three channel parsers, alert closure after complete and partial reads, HPD firm list keys and privacy, the mirror retry and a dry run.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/plans/nyc-rentals-app.md` (D12 and the order of work).

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-31)

- Built four Cron pipelines: three Telegram channels (daily) and the HPD firm lists (monthly, 720 hours). @ReRentalAlert writes each alert to `listings` and to `affordable_pathways` with `pathway_kind = 'telegram-rerental'`.
- Extracted `listing-sync.ts`, so operators, Telegram and the coming classifieds share one upsert, one lifecycle and one ZIP-to-borough table.
- Deviations from the sketch:
  - Re-rental pathways keep `nychdc_rerental = 0`, because the channel is not NYCHDC and the flag drives the NYCHDC building filter.
  - HPD firm rows store only the importer's columns. The website goes nowhere, and specialties do not go into `reserved_for`, which the UI reads as "homes adapted for".
  - @ReRentalAlert listings close with their pathways after a complete read. Broker channel listings never close, because an older post may still be for rent.
- Review fixes:
  - Kept only role mailboxes from mixed email lists.
  - Unified ZIP-to-borough (110xx was missing from one copy).
  - Guarded alert closure against partial reads.
  - Ported the recipe's div-stack scanner and its inline "Website:" split.
  - Restored the aptforrentNY `#N bedroom` fallback and lowercased Irina's neighbourhoods.
  - Shared the channel sync between handlers, named the HPD list constants, and moved text cleanup to `html-text.ts`.
  - Rewrote the pipeline descriptions and used New York's date for `retrieved_on`.
- Still open: `/affordable` does not list `telegram-rerental` pathways yet (`R12d`). The migration is not yet applied to remote D1.
