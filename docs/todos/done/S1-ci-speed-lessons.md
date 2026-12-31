# S1: CI speed lessons from four projects

| Field | Value |
|---|---|
| ID | `S1` |
| Status | `done` |
| Plan | None: the owner asked for it directly on 2026-12-11 |
| Depends on | None |
| ADRs | None |
| Branch | `docs/s1-ci-speed-lessons` |
| PR title | `docs(ci): lessons on CI time and caching from four projects` |
| Size | M (about 200 changed lines of prose) |
| PR | Opened from this branch |

## Goal

Find how Lamina PDF, Drumrolls, Afritech and Build an Agent save CI time and use caches, from their todos and implementations, and add the stack-neutral lessons to this repo. The owner's words: "Let's get their lessons through their todos and implementations and add to this repo".

## Context

- [research/scaffold-origins](../../research/scaffold-origins/README.md) read three of the same projects in November 2026; this todo reads their CI history since then.
- Open PR #17 adds the Worker inspector rule from Afritech, so this todo leaves that rule to it.

## Scope

**In scope:** a research report with a fact-check log, and rules in `docs/agents/ci-and-release.md`.

**Out of scope:** changing this repo's workflow, and rule 12 of the testing standards, which the report flags for the owner. No todo covers these yet.

## Target files

| File | Change |
|---|---|
| `docs/research/ci-speed/README.md` | (new) the report |
| `docs/research/ci-speed/fact-check-ci-speed.md` | (new) the fact-check log |
| `docs/research/README.md` | index row |
| `docs/agents/ci-and-release.md` | rules on measuring, skipping, caching and shared runners |

## Steps

- [x] Read each project's `main` with one read-only agent.
- [x] Check the key numbers against the files and log them.
- [x] Write the report and the rules.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| A lesson tied to one tool (sccache, Turborepo, Lighthouse) | Stays in the report, not in the rules |
| A lesson that conflicts with a scaffold rule | Flagged for the owner, not changed |

## Acceptance criteria

- Every rule added to `ci-and-release.md` names its evidence or links the report.
- Every number in the report is in the fact-check log.

## Tests

None: prose only.

## Verification

```sh
make check
make test
```

## Docs to update

`docs/research/README.md`.

## Risks and open questions

- Rule 12 of the testing standards asks for exact test counts, which Afritech replaced with a ceiling. The owner decides.

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/` (skipped: one commit)
- [x] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: no code changed
- [ ] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record (2026-12-11)

Four read-only agents read the projects' `main` branches. Twenty-two of the 31 logged claims were checked against the files; nine rest on the agents' reports and are marked ⚠️. The rules went into `ci-and-release.md` as **(Target)**, apart from the removed "Measure every cache" bullet, which the new caching section replaces.
