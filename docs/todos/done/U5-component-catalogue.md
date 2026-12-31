# U5: Component catalogue and browser checks

| Field | Value |
|---|---|
| ID | `U5` |
| Status | `done` |
| Plan | [plan](../../plans/component-library.md), decisions D7 and D8 |
| Depends on | `U3`, `U4` |
| ADRs | None |
| Branch | `feat/u1-component-library` |
| PR title | `feat(ui): build the component library` |
| Size | M |
| PR | — |

## Goal

Show every component in every state on one page, for the owner to look at and for the tests to check.

## Context

- The [plan](../../plans/component-library.md) holds the owner's approval and the decisions.
- The [component standards](../../standards/components.md) hold the rules for the look and the tests.

## Scope

**In scope:** the files below.

**Out of scope:** pages of the app, which `R6`, `R7a` and `R7b` build.

## Target files

| File | Change |
|---|---|
| `src/routes/components.tsx`, `src/catalogue/` | (new) the page and its samples |
| `e2e/`, `playwright.config.ts` | (new) the checks |
| `Makefile`, `.github/workflows/ci.yml` | `make test-browser` |

## Steps

- [x] Build from the approved boards.
- [x] Add the samples to the catalogue.
- [x] Test, review and fix.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A group that does not exist | The first group shows |
| A search engine | Told to skip the page |

## Acceptance criteria

- Each group passes the checks in four themes and at 360 px.
- No browser test takes longer than 5 s on a quiet machine.

## Tests

Browser: `e2e/catalogue.spec.ts`, from one table of groups. The branch adds more than three browser tests, because it adds the first suite.

## Verification

```sh
make check
make test
make test-browser
```

## Docs to update

The plan, `docs/agents/layout.md`, `docs/agents/commands.md` and the ownership table in the component standards.

## Risks and open questions

- The checks are not a full accessibility audit.

## Definition of done

- [x] Claimed: first commit put this file in `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose (the prose checker ran instead)
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-31)

The catalogue is at `/components`, one group at a time, with `noindex`. 36 browser tests passed in 18 s on 2026-12-31, in Chrome on a Mac. They cover ten groups in four themes and at 360 px.

Not checked: Safari, a real phone, a screen reader, and text at 200%.
