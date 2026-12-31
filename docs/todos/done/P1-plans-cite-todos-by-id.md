# P1: Plans name their todos by ID, and `make todos PLAN=<plan>` prints a plan's todos

| Field | Value |
|---|---|
| ID | `P1` |
| Status | `done` |
| Plan | None: a port of a change made in a project built from this scaffold, where plan links into `docs/todos/ready/`, `ongoing/` and `done/` made open PRs conflict |
| Depends on | None |
| ADRs | None |
| Branch | `feat/plans-cite-todos-by-id` |
| PR title | `feat(todos): plans name their todos by ID, and make todos prints a plan's todos` |
| Size | M (200-400) |
| PR | [#14](https://github.com/laudebugs/scaffold/pull/14) |

## Goal

A plan names its todos by bare ID, such as `` `B4` ``, never by a link into a todo state folder. A link into `ready/`, `ongoing/` or `done/` breaks whenever its todo moves, so every PR that finishes a todo also edits the plan, and open PRs that finish todos of the same plan conflict on the same lines. `make todos PLAN=<plan>` gives back what the links gave: each of the plan's todos with its state and file.

## Context

The project that made this change saw the conflict on most merges of PRs that finished todos from one plan.

## Scope

**In scope:** the plan helpers in `scripts/lib/todo-plans.mjs`, `check-todos.mjs`'s `--plan` view and its check of plan links, `make todos PLAN=<plan>`, the plan template, and the docs that describe the rule.

**Out of scope:** links between todos (a `Depends on` cell that links `../done/...`) still name folders. No todo covers them yet.

## Target files

| File | Change |
|---|---|
| `scripts/lib/todo-plans.mjs` | (new) `planSlugOfCell`, `todoFolderLinks` |
| `scripts/check-todos.mjs` | Each todo carries `planSlug`; `--plan <slug>`; fails on a plan link into a state folder |
| `scripts/test/todo-plans.test.mjs` | (new) tests on fixtures |
| `Makefile` | `make todos PLAN=<plan>` |
| `docs/plans/TEMPLATE.md`, `docs/plans/README.md` | The bare-ID form |
| `docs/todos/README.md`, `docs/todos/TEMPLATE.md`, `docs/agents/commands.md` | Describe the rule and the command |

## Steps

- [x] Write the helpers and their tests.
- [x] Wire them into `check-todos.mjs` and the `Makefile`.
- [x] Update the docs.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Plan cell links two plans | The todo belongs to the first |
| Plan cell is `None` or prose | The todo belongs to no plan |
| A plan links a state folder itself, or its `README.md` | Allowed: neither moves |
| A ```` ``` ```` line inside a `~~~` block | Part of the block |
| A fence line with words after it, such as ```` ```js ````, inside a block | Part of the block: only a bare fence closes one |
| A folder path inside a code span or fenced block | Not a link, not reported |
| `--plan` with no name, or an unknown plan | Exit 2, naming the plans there are |
| A plan no todo names | Says so, exit 0 |

## Acceptance criteria

- `make todos PLAN=bootstrap` says no todo names it, and exits 0.
- `make check-docs` fails on a plan line such as `[B4](../todos/ready/B4-thing.md)`, naming the file, line and link.

## Tests

`scripts/test/todo-plans.test.mjs`: the helpers directly, and `check-todos.mjs` run on a fixture tree.

## Verification

```sh
make check
make test
```

## Docs to update

`docs/todos/README.md`, `docs/todos/TEMPLATE.md`, `docs/plans/README.md`, `docs/plans/TEMPLATE.md`, `docs/agents/commands.md`.

## Risks and open questions

- Open PRs that link a plan into a state folder fail `make check-docs` once this lands. Rewrite the link as a bare ID.
- Only inline links are checked; a reference-style link (`[B4]: ../todos/ready/B4-thing.md`) passes.
- A Plan row whose plan link resolves to no plan, such as a wrong depth, puts the todo in no plan without a warning.

## Implementation Record (2026-12-11)

**Built:**
- `scripts/lib/todo-plans.mjs`: `STATES`, `planSlugOfCell` and `todoFolderLinks`.
- `scripts/check-todos.mjs`: each todo carries `planSlug`. `--plan <slug>` prints that plan's todos with their files; it exits 2 on an unknown plan or a missing name, and says so when no todo names the plan. The check fails on a plan link into a state folder, with the file, line and link target.
- `make todos PLAN=<plan>`.
- The docs listed above.
- `scripts/test/todo-plans.test.mjs`: 11 tests.

**Deviations from the source change:**
- The module is `todo-plans.mjs`, not `todos.mjs`: the create-kanban skill copies its own `todos.mjs` into `scripts/lib/`.
- A link to a state folder itself, or to its README, is allowed; `docs/plans/bootstrap.md` links the wishlist in `ready/README.md`.
- From review: fences close only on a bare fence of their own character, `todos` must be a whole path segment, `--plan` works without `--board`, and a flag after `--plan` is a missing name. `todosOfPlan` is inlined.
- No scaffold plan linked a todo, so no plan needed rewriting.

**Still open:** the two limits under Risks, and links between todos, which still name folders.

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/` (it was new, so it was added in `ongoing/`)
- [x] Follows the applicable guidelines
- [x] Correctness review by a fresh subagent in place of `/code-review`; findings and fixes in commit messages; two limits left as Risks
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose: not run; the prose follows the `writing` rules
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
