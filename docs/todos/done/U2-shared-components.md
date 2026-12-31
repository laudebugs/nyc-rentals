# U2: Shared components

| Field | Value |
|---|---|
| ID | `U2` |
| Status | `done` |
| Plan | [plan](../../plans/component-library.md), decisions D1 |
| Depends on | `U1` |
| ADRs | None |
| Branch | `feat/u1-component-library` |
| PR title | `feat(ui): build the component library` |
| Size | L (over 400: see D7 in the plan) |
| PR | — |

## Goal

Build every approved component other than the editor and the table, so that a page needs no control of its own.

## Context

- The [plan](../../plans/component-library.md) holds the owner's approval and the decisions.
- The [component standards](../../standards/components.md) hold the rules for the look and the tests.

## Scope

**In scope:** the files below.

**Out of scope:** pages of the app, which `R6`, `R7a` and `R7b` build.

## Target files

| File | Change |
|---|---|
| `src/components/*.tsx` | (new) one file for each component |
| `src/styles/*.css` | (new) their look |
| `src/lib/money.ts`, `days.ts`, `links.ts` | (new) read what people type |

## Steps

- [x] Build from the approved boards.
- [x] Add the samples to the catalogue.
- [x] Test, review and fix.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A value that the listing does not state | "Not stated", never a guess or a zero |
| A home that nobody rents out | "Not for rent", with the last known rent |
| Scripts are off | A select is the browser's own |
| `3.5k` typed as a rent | $3,500 |
| 29 February in a year without one | Refused, with a sentence that says what works |

## Acceptance criteria

- Every list, menu and dialog works by keyboard and gives the focus back.
- Controls are at least 44 px on a touch screen, and nothing scrolls sideways at 360 px.
- No component has a color value of its own.

## Tests

Unit: `test/lib/reading.test.ts`. Browser: `e2e/controls.spec.ts` for keys and focus.

## Verification

```sh
make check
make test
make test-browser
```

## Docs to update

The plan, `docs/agents/layout.md`, `docs/agents/commands.md` and the ownership table in the component standards.

## Risks and open questions

- None

## Definition of done

- [x] Claimed: first commit put this file in `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose (the prose checker ran instead)
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-31)

Every approved component is in `src/components/`. The review found focus lost in menus, a suggestion chosen unseen, and typed text dropped when a panel closed. All are fixed.

Not checked: Safari, a real phone, a screen reader, and text at 200%.
