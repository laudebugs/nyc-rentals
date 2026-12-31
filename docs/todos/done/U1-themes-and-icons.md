# U1: Themes, type and icons

| Field | Value |
|---|---|
| ID | `U1` |
| Status | `done` |
| Plan | [plan](../../plans/component-library.md), decisions D3, D4 and D9 |
| Depends on | None |
| ADRs | None |
| Branch | `feat/u1-component-library` |
| PR title | `feat(ui): build the component library` |
| Size | M |
| PR | — |

## Goal

Give every part of the app its colors, type and icons from one place, with the theme right on the first paint.

## Context

- The [plan](../../plans/component-library.md) holds the owner's approval and the decisions.
- The [component standards](../../standards/components.md) hold the rules for the look and the tests.

## Scope

**In scope:** the files below.

**Out of scope:** pages of the app, which `R6`, `R7a` and `R7b` build.

## Target files

| File | Change |
|---|---|
| `src/styles/tokens.css`, `src/styles/base.css` | (new) color roles, type and focus |
| `src/lib/theme.ts` | (new) reads and writes the cookie |
| `src/components/ThemeProvider.tsx`, `ThemePicker.tsx`, `Icon.tsx` | (new) |
| `src/routes/__root.tsx` | draws the theme on the server |

## Steps

- [x] Build from the approved boards.
- [x] Add the samples to the catalogue.
- [x] Test, review and fix.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| No cookie, or one with a value nobody knows | The theme follows the device |
| The device changes from light to dark | Colors follow, if the theme is Auto |

## Acceptance criteria

- Text has a contrast of at least 4.5:1 in all four sets of colors, and borders at least 3:1.
- The first HTML from the server carries the chosen theme.

## Tests

Unit: `test/components/tokens.test.ts` for contrast, `test/lib/reading.test.ts` for the cookie. Browser: one test of the picker and the first paint.

## Verification

```sh
make check
make test
make test-browser
```

## Docs to update

The plan, `docs/agents/layout.md`, `docs/agents/commands.md` and the ownership table in the component standards.

## Risks and open questions

- The component library has no app icon or logo yet.

## Definition of done

- [x] Claimed: first commit put this file in `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose (the prose checker ran instead)
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-31)

The four sets of colors, the type, the icons and the server-drawn theme are built. Each role is written once with `light-dark()`, so light and dark cannot drift apart. 8 unit tests measure contrast.

Not checked: Safari, a real phone, a screen reader, and text at 200%.
