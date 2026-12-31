# U3: Letter editor

| Field | Value |
|---|---|
| ID | `U3` |
| Status | `done` |
| Plan | [plan](../../plans/component-library.md), decisions D2 and D5 |
| Depends on | `U2` |
| ADRs | None |
| Branch | `feat/u1-component-library` |
| PR title | `feat(ui): build the component library` |
| Size | M |
| PR | — |

## Goal

Let a person change a letter to a manager before it goes out, with facts that the app keeps right.

## Context

- The [plan](../../plans/component-library.md) holds the owner's approval and the decisions.
- The [component standards](../../standards/components.md) hold the rules for the look and the tests.

## Scope

**In scope:** the files below.

**Out of scope:** pages of the app, which `R6`, `R7a` and `R7b` build.

## Target files

| File | Change |
|---|---|
| `src/components/editor/` | (new) the editor, its toolbar, facts and plain text |
| `src/styles/editor.css` | (new) |

## Steps

- [x] Build from the approved boards.
- [x] Add the samples to the catalogue.
- [x] Test, review and fix.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A fact changes, then Undo brings back an old sentence | The sentence shows the new fact |
| A `javascript:` address | Refused |
| A letter over the limit | Kept whole, and cannot be approved |
| A link on words that hide its address | Plain text adds the address in brackets |

## Acceptance criteria

- A letter with a missing fact cannot be approved.
- The plain text is what a contact form gets, and the count is of that text.

## Tests

Unit: `test/components/letter-text.test.ts`. Browser: `e2e/editor.spec.ts`.

## Verification

```sh
make check
make test
make test-browser
```

## Docs to update

The plan, `docs/agents/layout.md`, `docs/agents/commands.md` and the ownership table in the component standards.

## Risks and open questions

- Sending a letter belongs to `R7a`.

## Definition of done

- [x] Claimed: first commit put this file in `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose (the prose checker ran instead)
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-31)

The editor, facts, links and plain text are built. The review found that a sent letter kept its old words when another one opened. That is fixed. Tests cover Undo with a changed fact, and a letter over the limit.

Not checked: Safari, a real phone, a screen reader, and text at 200%.
