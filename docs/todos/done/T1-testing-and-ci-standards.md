# T1: Testing standards, and CI that runs only what a change can affect

| Field | Value |
|---|---|
| ID | `T1` |
| Status | `done` |
| Plan | None: the owner asked on 2026-12-10 to bring a project's test-suite and CI improvements into the scaffold, "as things to follow when writing tests, doing ci runs" |
| Depends on | None |
| ADRs | None |
| Branch | `docs/testing-and-ci-standards` |
| PR title | `docs(standards): testing rules and CI that runs only what a change can affect` |
| Size | M (200-400) |
| PR | [#11](https://github.com/laudebugs/scaffold/pull/11) |

## Goal

Give every project built from the scaffold the rules that kept one project's test suite fast: twelve rules for writing tests, budgets that make each new test visible in review, and CI that runs only the suites a change can affect. The rules come from an audit that cut that project's `make test` from about 13 minutes to about 5 without dropping a check.

## Context

- `docs/guidelines/maintainability.md`, "Baselines that only shrink": the count check follows it.
- `AGENTS.md` agreements 6 and 7: a failing test is investigated, and a UI is proved in a browser.

## Scope

**In scope:**
- `docs/standards/testing.md`: the twelve rules, budgets, a change checklist, and slots for the stack's levels.
- `docs/agents/ci-and-release.md`: path-filtered jobs, drafts on the quick lane, CI on `main`, the merge guard, no skip-CI marker, and checks for what CI cannot see.
- `.github/workflows/ci.yml`: drafts skip `code`; `ready_for_review` and pushes to `main` trigger runs; a `tooling` output; `gate` needs `changes`.
- `Makefile`: `check-docs` fails on conflict markers; `make test` honours `RUN_TOOLING_TESTS=false`.
- The claim rule in `docs/guidelines/git-workflow.md` and `docs/todos/README.md` drops the skip-CI marker; claims open as drafts.

**Out of scope:** a generic test-count script, because each stack counts tests its own way. The standard describes the count check as **(Target)**.

## Steps

- [x] Standard, CI doc and workflow changes.
- [x] `make check`, `make test`, `RUN_TOOLING_TESTS=false make test`, and a planted conflict marker failing `make check-docs`; `actionlint` on the workflow.
- [x] `/code-review`, readability review, `/writing-review`; fix findings.

## Acceptance criteria

`make check` and `make test` pass. `make check-docs` fails on a tracked file holding a conflict marker. A draft PR's run skips `code`, and marking it ready runs `code`.
