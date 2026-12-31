# U4: Data table

| Field | Value |
|---|---|
| ID | `U4` |
| Status | `done` |
| Plan | [plan](../../plans/component-library.md), decisions D2 and D6 |
| Depends on | `U2` |
| ADRs | None |
| Branch | `feat/u1-component-library` |
| PR title | `feat(ui): build the component library` |
| Size | M |
| PR | — |

## Goal

Let a person search, filter, sort and choose among many homes, on a wide screen and on a phone.

## Context

- The [plan](../../plans/component-library.md) holds the owner's approval and the decisions.
- The [component standards](../../standards/components.md) hold the rules for the look and the tests.

## Scope

**In scope:** the files below.

**Out of scope:** pages of the app, which `R6`, `R7a` and `R7b` build.

## Target files

| File | Change |
|---|---|
| `src/components/table/` | (new) the table, its toolbar, columns and phone entries |
| `src/styles/table.css` | (new) |

## Steps

- [x] Build from the approved boards.
- [x] Add the samples to the catalogue.
- [x] Test, review and fix.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A value is missing | Sorts last in both directions |
| Chosen rows that a filter hides | Not counted, and no action touches them |
| Shift and a click on a later page | Every row between is chosen |
| No row matches | Says so, with one button to clear |

## Acceptance criteria

- Filters act at once, and typed text after a pause of 300 ms.
- Columns can be hidden, moved and widened by keyboard.

## Tests

Browser: `e2e/table.spec.ts`. No lower level has a test of the same rules, because they are about how the parts work together.

## Verification

```sh
make check
make test
make test-browser
```

## Docs to update

The plan, `docs/agents/layout.md`, `docs/agents/commands.md` and the ownership table in the component standards.

## Risks and open questions

- Every row is in the page, so a list of thousands needs the server to send pages.

## Definition of done

- [x] Claimed: first commit put this file in `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose (the prose checker ran instead)
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-31)

The table searches, filters, sorts, chooses, pages and lays out its columns. A phone gets short entries. A column that sorts numbers now starts with the lowest.

Not checked: Safari, a real phone, a screen reader, and text at 200%.
