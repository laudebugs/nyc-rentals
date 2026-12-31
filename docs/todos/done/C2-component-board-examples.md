# C2: Component board examples in make-design

| Field | Value |
|---|---|
| ID | `C2` |
| Status | `done` |
| Plan | None: the owner asked for it directly on 2026-12-11 |
| Depends on | None |
| ADRs | None |
| Branch | `feat/component-board-example` (named before this todo had an ID) |
| PR title | `docs: add component board examples` |
| Size | L (about 690 changed lines, of which about 620 are the two HTML boards; the prose is under 100 lines, and the boards cannot be split usefully) |
| PR | [#15](https://github.com/laudebugs/scaffold/pull/15) |

## Goal

Give anyone building components an example of the board to draw first. The owner's words: "take your component board and add it as an example to scaffold when building out components - as a html file", corrected to "component boards", plural, so both of one project's boards come over.

## Context

- [`docs/standards/components.md`](../../standards/components.md), rule 1, says what a Components board must show. The examples show one that follows it.

## Scope

**In scope:** the project's canonical Components board and its earlier component kit, each as one self-contained HTML file, with the project's name, logo, companies, people, news, decisions and internal todo and PR references replaced; a link to both from the `make-design` skill.

**Out of scope:** redrawing either board, and changing any rule in the skill or the components standard. No todo covers these.

## Target files

| File | Change |
|---|---|
| `.agents/skills/make-design/examples/component-board.html` | (new) the full board: every component in light and dark, desktop and 360 px, with states, files and status |
| `.agents/skills/make-design/examples/component-kit.html` | (new) the earlier one-page kit |
| `.agents/skills/make-design/SKILL.md` | step 3 links both, says which to copy, and links `components.md` rule 1 |

## Steps

- [x] Copy both boards and replace what ties them to the source project.
- [x] Label each board as an example with invented content.
- [x] Link both from step 3 of the skill.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Opened from disk with no network | Layout and colours intact; text falls back to system fonts |
| Searched for the source project's name, companies or decision labels | No matches |
| Opened on a 1280 px screen | No sideways scrolling; dark panels sit below light ones |

## Acceptance criteria

- Both files open from disk and render in light and dark.
- Neither file names the source project, its companies, its outlets, its decision labels or its internal todo and PR numbers.
- The skill links both and names the full board as the one to copy.

## Tests

None: the change adds static HTML examples and prose, and no code.

## Verification

```sh
make check
make test
```

Then search both HTML files for the source project's name and decision labels, and render the full board at 1280 px.

## Docs to update

None beyond the skill.

## Risks and open questions

- The sample place names (Nigeria, Kenya, Nairobi, Lagos) stay as realistic content, so a reader may guess the kind of product the boards came from.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/` (skipped: the todo was written after the work)
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: no code changed
- [ ] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-11)

Copied both boards and replaced, by script, the product name and logo (a plain square mark), every real company, outlet and headline (invented names; the source URL became `brightledger.example`), and the internal todo, agent and PR numbers. Each board's intro now says it is an example with invented content, and the full board's says its file paths show one Astro layout. Kept every component, state, token and the Google Fonts link; no font files are committed.

After `/code-review` and a design review: stated the source project's picks in plain words instead of their option labels and dates; let the full board's panel rows wrap so it fits a 1280 px screen; removed unused CSS; cut the skill's new rules back to links, pointing at `components.md` rule 1 for what a board shows.
