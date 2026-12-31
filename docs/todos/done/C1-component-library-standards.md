# C1: Component library standards, and the generic patterns to avoid

| Field | Value |
|---|---|
| ID | `C1` |
| Status | `done` |
| Plan | None: the owner asked on 2026-12-10 to add "instruction on building out a component library that we've used so far - things to avoid things that feel generic like our bar on the left" |
| Depends on | None |
| ADRs | None |
| Branch | `docs/component-library-standards` |
| PR title | `docs(standards): component library rules and the generic patterns to avoid` |
| Size | S (under 200 changed lines) |
| PR | [#12](https://github.com/laudebugs/scaffold/pull/12) |

## Goal

Give every project built from the scaffold the way one web app designed, approved and built its component library, and the generic patterns its owner rejected: the side-stripe callout, the native dropdown, the default focus ring, a mark reused for two meanings, stock icon sets and Apply buttons on filters.

## Context

- `docs/standards/testing.md`: the catalogue test follows its budgets.
- `docs/guidelines/maintainability.md`: the duplicate-style check keeps a baseline that only shrinks.
- `.agents/skills/make-design` and `make-design-review`: they draw and check the board.

## Scope

**In scope:**
- `docs/standards/components.md`: the rules, budgets, a change checklist and a verification matrix.
- Index rows in `docs/standards/README.md` and `AGENTS.md`.

**Out of scope:** a working duplicate-style check script and a catalogue page, because each stack builds them differently. The standard describes them as **(Target)**, with FILL IN slots.

## Steps

- [x] Standard and index rows.
- [x] `make check`.
- [x] `/writing-review`; fix findings.

## Acceptance criteria

`make check` passes, and the standards index and `AGENTS.md` list the new standard.
