# R13: Show which affordable homes fit a household

| Field | Value |
|---|---|
| ID | `R13` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D11 and D12 |
| Depends on | R9g, R10 |
| ADRs | [0004](../../decisions/0004-cloudflare-cron-and-access-admin.md) |
| Branch | `claude/loving-brown-hdvl6m` |
| PR title | `feat(affordable): show which homes fit a household` |
| Size | L |
| PR | — |

## Goal

A person gives a household size and an income, and the page of affordable homes shows which homes take them, with the rent and the limits of each.

## Context

- `R9g` reads each re-rental notice, but only to tell free homes from a waiting list. The same notice states rent and income limits by household size.
- The income filter compared one range for the whole building, so it kept buildings where no single home takes the household.

## Scope

**In scope:**
- Read the homes of each notice in the daily pipeline, and fill rents, sizes and limits for new re-rentals.
- Store each lottery's address, point, opening date and the shares kept for groups.
- Filter by household size, and check size, income and bedrooms against one and the same home.
- A panel in each row with all homes and limits.

**Out of scope** (no todo yet):
- Rents and lowest incomes of lotteries. Only the Housing Connect site has them.
- Mitchell-Lama waiting lists.
- Points on the map for re-rentals that match no building.

## Target files

| File | Change |
|---|---|
| `migrations/0013_affordable_homes.sql` | (new) six columns |
| `src/worker/ingest/notice-homes.ts` | (new) reads the table of a notice |
| `src/worker/ingest/rerental-facts.ts`, `src/worker/ingest/lottery-details.ts` | (new) the facts that the two pipelines store |
| `src/shared/income-limits.ts` | (new) the area median income by household size |
| `src/shared/affordable-fit.ts` | (new) whether a building fits a household |
| `src/worker/api/affordable.ts` | (edit) the `household` parameter, and fits first |
| `src/web/components/OpportunityDetails.tsx` | (new) the panel |

## Steps

- [x] Parse the 27 live notices and compare them with the facts that a person read.
- [x] Store the facts, filter on them, and show them.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A table that does not add up | No homes are stored, and the run's summary names the building |
| A waiting list with one span for 1 to 7 people | It may fit, but never counts as a fit |
| A lottery | It leaves the list only when the income is above its highest band, or when no home has the right size |
| A notice that replaces another | Nothing from the old notice stays, except for whom the home is reserved |
| The address dataset is down | The lotteries still update, and the summary says so |
| A row stored before this change | The next run reads its notice again |

## Acceptance criteria

- The parser agrees with the hand-read limits on every notice, or the notice shows that the hand-read value is wrong.

## Tests

- Vitest in `test/worker/` and `test/lib/`, and Playwright in `e2e/affordable.spec.ts`.

## Verification

```sh
make check
make test
make test-browser
```

## Docs to update

- `docs/plans/nyc-rentals-app.md`, `README.md`.

## Risks and open questions

- HUD publishes new limits each spring. Update `src/shared/income-limits.ts` then. The re-rental pipeline names the notices that disagree with it in its summary on `/admin`.

## Definition of done

- [x] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md` (pending: there is no pull request yet)
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose (not run)
- [x] `make check` and `make test` green
- [x] Implementation Record added

## Implementation Record

Dated 2027-01-01.

- **Parser:** it read homes in all 27 live notices. The lowest and highest income match the hand-read ones in 26. For The Garnet the notice itself starts at $81,463, for its studio, and the hand-read $130,869 missed that.
- **Pipelines:** both ran on live data in Node, into a scratch database. They have not run on Cloudflare.
- **Income limits:** the notices state the 2026 medians for 1 to 7 people. The value for 8 people follows HUD's rounding rule and is not checked against a published chart.
- **Design:** a closed panel in each row, from existing components, so no options were compared. Checked in Chromium at 1440 px in light and dark, and at 360 px.
- **Review:** a fresh reviewer read the diff for correctness and readability. Nine of its findings are fixed. The tenth asked to split the loop of the notice reader; it stays whole, with a sample of its input above it, because its steps share their state.
- **Not covered:** the page cannot tell which home of a building is free, or kept for older or disabled people. It asks the reader to check the notice.
- **Deploy:** `pnpm run release` applies migration 0013 and then deploys. Before the merge, the owner sets it as the deploy command in Cloudflare, with a token that may edit D1.
