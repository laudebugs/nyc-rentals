# U4: Data table

| Field | Value |
|---|---|
| ID | `U4` |
| Status | `ongoing` |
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

- [ ] Build from the approved boards.
- [ ] Add the samples to the catalogue.
- [ ] Test, review and fix.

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

- [ ] Claimed: first commit put this file in `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
