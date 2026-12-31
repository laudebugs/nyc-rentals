# Git workflow

## Use a bare repo and one worktree per todo

```sh
scripts/setup-bare-clone.sh git@github.com:you/project.git ~/git
# -> ~/git/project.git/{main, feat-login, fix-crash, ...}
```

- `main/` is **read-only**. Never commit in it, and never reuse another todo's worktree.
- One worktree per todo, named after the branch with `/` replaced by `-`. Review worktrees: `pr-<number>-review`.
- A plain clone also works; `scripts/worktree-new.sh` creates sibling worktrees there too.
- Dependencies (`node_modules/`, `target/`) are per worktree: install in each.
- **MUST NOT `git stash`.** `refs/stash` is shared by every worktree. Commit `wip: ...` and squash later.

## Start

```sh
scripts/worktree-new.sh feat/b2a-login-form --session my-session   # pulls main, creates ../feat-b2a-login-form, logs owner
node scripts/todo-claim.mjs claim B2a --session my-session         # checks global claims in <1s and moves ready/ -> ongoing/
```

## Ask and log before writing to another worktree

Unlogged cross-session edits overwrite parallel work silently. Every session reads sibling worktrees freely, while writes follow one logged rule:

- Each worktree logs its owning session in `.git/worktree-locks.jsonl` (inside the shared git common directory).
- Before writing to another session's worktree, run `node scripts/worktree-write-request.mjs --worktree <path> --requester <id> --reason "<why>"`. The script enforces `worktrees.writeLockPolicy` (`owner-decides`, `owning-session-decides`, or `deny-cross-write`) from `project-policy.json` and appends every request and decision to the log.
- Unregistered worktrees (including read-only `main/`) deny write requests by default.

## Cancel superseded PR CI on review findings

When an independent reviewer finds fixes while PR checks are still running, stop the stale run immediately to save compute:

```sh
make ci-cancel PR=<PR#>
```

`scripts/ci-cancel.mjs` checks `ci.cancelOnReviewFindings` in `project-policy.json` and cancels active runs for that PR's head commit.

## Branches

`<type>/<short-description>` in kebab-case. `type` is a Conventional Commit type: `feat fix docs refactor test perf build ci chore spike`. Include the todo ID when there is one: `feat/b2a-login-form`. Branches are short-lived. Rebase on `origin/main`; do not merge main in. Plans get their own `docs/<name>-plan` branch, so a plan lands before implementation.

## Commits

Conventional Commits: `type(scope): summary`. Summary is imperative, lowercase, no period, about 72 characters. Breaking changes use `!` or a `BREAKING CHANGE:` footer. The body explains **why**. Agent commits end with the attribution trailer the harness configures.

## Pull requests

- One PR per todo; one thing; under about 400 changed lines (the todo template's size L is the exception: split it if you can).
- The title is a Conventional Commit line: it becomes the squash commit.
- Description: Summary, what changed, sources and decisions, Test plan.
- Docs change in the same PR as the code.
- Claim a todo by opening the PR at once, as a draft, with a first commit that moves the todo to `ongoing/`. A draft runs only the quick CI lane, so the claim costs little. Never write a skip-CI marker in a commit message ([CI and release](../agents/ci-and-release.md)).

## Review

1. `/code-review high <PR#>` without `--comment`, so findings stay out of PR comments.
2. Fix findings in new commits; each message lists the findings it fixes. A regression test for a finding should fail on the pre-fix code.
3. More than 6 confirmed findings: run a second, lower-effort review. A finding shown false does not count.
4. Prose changes: `/writing-review` after the code is final. If a prose fix changed code, run one more low review, then stop; further findings go in the PR description as follow-ups.
5. Reviewer order: correctness and safety, API surface, boundaries, tests, then docs and style. Leave to tools what a tool can enforce.

## Code is written and reviewed for readability

Owner's rule, 2026-12-03. Write and refactor code by [`write-readable-code`](../../.agents/skills/write-readable-code/SKILL.md). A PR that changes code also gets that skill's readability review, alongside `/code-review`.

1. Give the diff to a fresh subagent with the skill and none of the author's reasoning, because authors cannot see their own gaps.
2. Fix each **Require** finding. Fix the others, or explain why they stand. Commit fixes apart from behaviour changes, and list each finding in the commit message.
3. Fix a bug found on the way as a separate change with its own test.

## Squash-merge with an explicit body

When every finding is fixed or explained, add the `reviews-done` label, then merge your own PR once every check on the latest head is done and it does not conflict with `main`; no person decides. When the project adds a pipeline merge step, the pipeline does the merge. "Merge only when every check is done on the latest head" in [CI and release](../agents/ci-and-release.md) lists the four conditions and a guard command. Linear history.

```sh
gh pr merge <PR#> --squash --delete-branch --body "<summary of the change>"
```

**Always pass `--body`.** The default squash body lists every commit message, so a skip-CI marker in any of them would skip `main`'s CI run.

## Clean up

```sh
scripts/worktree-clean.sh feat/b2a-login-form   # refuses unless the PR is MERGED
```

`git worktree list` should show only live work.

## Releases

After a version PR merges, merge nothing else until the release run completes: `gh run list --workflow release.yml --limit 1 --json status,conclusion`.
