# CI and release

## Principles

- CI calls the same `make` targets developers run.
- **One aggregate gate job** (`gate`) is the only required status check in branch protection. Individual jobs can then change without editing the protection rule.
- Permissions default to `contents: read`; a job asks for more only when it needs it.
- Concurrency cancels superseded runs on a PR. Deploys are serialized and never cancelled.
- Every job has `timeout-minutes`.
- No retries in PR lanes: report flaky tests, do not hide them.
- Hangs are caught by the test runner's timeout, not by wall-clock assertions.
- How to write tests that keep CI fast: [testing standards](../standards/testing.md).

## Run only what a change can affect

Every PR pays for CI time, so each job runs only when its result could change. **(Current)** marks what `.github/workflows/ci.yml` does today; **(Target)** marks what your stack wires.

- **The `changes` job classifies the diff against `project-policy.json`.** `scripts/ci-classify.mjs` reads `ci.prTrigger` (`ready-only`, `every-push`, or `label-only`) and `ci.paths` (`docs`, `code`, `tooling`) so policy and workflow never drift. Add `labeled` to `pull_request.types` in `ci.yml` only when switching `ci.prTrigger` to `label-only`. `make check-docs` verifies the workflow stays wired to the classifier. **(Current)**
- **Draft PRs run the quick lane only under `ready-only`:** `changes`, `docs` and `gate`. The `code` job runs when the PR is marked ready (`gh pr ready <PR#>`), and on each push after that. Mark a PR ready before you wait on its checks. **(Current)**
- **Cancel active PR CI when review finds fixes.** Run `make ci-cancel PR=<PR#>` (`scripts/ci-cancel.mjs`) when a reviewer flags changes while CI is running so stale runs do not burn runner minutes. **(Current)**
- **Collapse pipeline logs by default and switch verbosity per run.** `scripts/ci-step.sh` and `.github/actions/run-step/action.yml` wrap each phase in `::group::` … `::endgroup::` under `concise` mode. They record phase durations, append a table to `$GITHUB_STEP_SUMMARY`, and print the failing tail outside the group on error. Override `ci.logVerbosity` from `project-policy.json` via `workflow_dispatch` (`concise`, `verbose`, `debug`), `CI_LOG_VERBOSITY`, or GitHub's debug rerun (`RUNNER_DEBUG=1`). **(Current)**
- **CI also runs on every push to `main`.** A merge can break `main` even when both PRs passed alone, and the push run catches it. Push runs are grouped by run, so one never cancels another. **(Current)**
- **Tooling tests run only when the tooling changes.** The `todos` output turns on the todo tooling's tests (`.agents/skills/create-kanban/` and the todo check's plan links) when a PR changes those files. The `tooling` output turns on the tests of the rest of `scripts/` and `.agents/skills/` when a PR changes them. A change to the `Makefile` or `ci.yml` turns on both, and `main` always runs both. Locally, `make test` runs them all. See rule 10 in the [testing standards](../standards/testing.md). **(Current)**
- **Measure where the wall-clock time goes before you tune.** Time the queue as well as the jobs: Lamina's macOS jobs waited 10–59 minutes for a runner and compiled for 1.5–4.3. Fix the biggest wait first ([CI speed research](../research/ci-speed/README.md), December 2026). **(Target)**
- **Skip a job that already passed on the same inputs.** Hash the files the job reads, and save an empty cache entry named after the hash when it passes. A later run that finds the entry skips the job; an evicted entry only costs a rerun. **(Target)**
- **Move slow, rarely failing jobs off PRs.** Run them nightly or on `main`, and have the owner accept that a break in them shows up a run later. Never cancel `main`'s runs to save time: when Lamina tried it, newer pushes cancelled older runs, and only 11 of 59 pushes ran to a green finish. **(Target)**
- **Performance budgets run only when what they measure changes.** Give a page-speed or bundle-size check its own output, listing the source, data and lockfile paths it depends on. **(Target)**
- **Print each phase's duration** at the end of the job, so slow phases show without a profiler. Report durations; never assert them. **(Target)**

## Cache only what a measurement says pays

Three of four projects removed or rebuilt a cache that cost more than it saved ([CI speed research](../research/ci-speed/README.md), December 2026).

- **Write the keep-or-remove rule before the trial.** For example, "a third faster on the slowest job, on hits and misses". Measure both, and remove the cache when it misses the bar. **(Target)**
- **Save caches from `main` only; pull requests restore.** GitHub keeps 10 GB of cache per repository and evicts the oldest first, so per-PR saves push out `main`'s caches. Jobs that build the same thing share one key, and one of them saves it. **(Target)**
- **Key a cache on the OS, the CPU architecture and one named lockfile.** Native binaries differ per architecture. A `**/` glob over lockfiles walks `node_modules` on a self-hosted runner. **(Target)**
- **Give each thing one cache.** Two layers for the same packages broke Drumrolls' CI after every real step had passed. **(Target)**
- **Declare every input of a result cache, environment variables included,** and never cache browser test results. **(Target)**
- **Keep dependency caches out of release builds and of jobs that run untrusted code,** so a tampered store never reaches `main`. **(Target)**
- **On a self-hosted runner, keep the package store warm on disk** instead of restoring an archive: Afritech's install fell from up to six minutes to under 30 seconds. **(Target)**

## Self-hosted runners need unique ports, paths and limits

A self-hosted runner runs several jobs on one machine and keeps its disk between them, so anything at a fixed port or path breaks a neighbour ([CI speed research](../research/ci-speed/README.md), December 2026). These rules are **(Target)** for projects with self-hosted runners.

- **Pick ports right before use, and keep tool folders per job** (under `$RUNNER_TOOL_CACHE` or the job's temp folder): package stores, browser installs and debugger ports all collided at Afritech.
- **Cap test workers per machine.** One overloaded Afritech machine failed 48 % of its jobs against 14 % on another.
- **Give each test run one temp root, removed at teardown.** Leaked temp folders filled a Drumrolls runner with 120 GB.
- **Record the machine's state when a job fails:** memory, disk, sleep and wake, and port holders. Five Afritech failures turned out to be a full disk.
- **Plan the security cost.** PR code runs as the runner's user, with that user's logins.
- **Run the job that picks a runner on a self-hosted runner too.** Drumrolls' picker ran on GitHub-hosted runners, so when those stopped starting, no job ran.

## Merge only when every check is done on the latest head

A green `gate` from an earlier run, or from a draft, proves nothing about the commit you merge. Before `gh pr merge`, check four things:

1. The PR is ready, not a draft.
2. The branch contains the latest `origin/main`: `git merge-base --is-ancestor origin/main HEAD`. If it does not, bring `main` in and wait for the new checks.
3. The head commit has a non-empty check list, and every check finished as success or skipped. A run that has not started reports no checks, so wait until one exists.
4. For a PR that changes code, the `code` job **succeeded** on that exact head. Skipped is not enough.

Chain the guard to the merge with `&&`, never `;`. With `;`, a failed or empty check list still merges. A PR that changes code adds the last clause, so a skipped `code` job blocks the merge:

```sh
# Every PR: a non-empty check list, all finished as success or skipped.
ALL_DONE='length > 0 and all(.state == "SUCCESS" or .state == "SKIPPED")'
# A PR that changes code: the code job also succeeded on this head.
CODE_RAN='any(.name == "code" and .state == "SUCCESS")'

gh pr checks <PR#> --json name,state -q "$ALL_DONE and $CODE_RAN" \
  | grep -qx true && gh pr merge <PR#> --squash --delete-branch --body-file summary.md
```

For a docs-only PR, drop `and $CODE_RAN`, because its `code` job is skipped by design.

The same holds before a push: `make check && git push`, never `make check; git push`.

## Never skip CI from a commit message

Never put `[skip ci]` or `[ci skip]` in a commit message, claim commits included. A squash merge can copy branch commit text into `main`'s commit, and that commit then skips `main`'s own CI run. GitHub matches the marker anywhere in the message, even in a sentence about it: when a commit or PR body discusses it, write "the skip-CI marker" instead. Always merge with an explicit `--body` or `--body-file` (see [git workflow](../guidelines/git-workflow.md)).

## Catch what the checks cannot see

- **Merge-conflict markers.** `make check-docs` fails when a tracked text file holds a line that starts with seven `<` or seven `>` and a space. Run `make check` after every merge, before you push. **(Current)**
- **Two branches that raise the same baseline line.** If each adds one test and moves the line from 10 to 11, git sees identical edits and merges them cleanly at 11, though the suite now has 12. After you merge `main` in, run the count check again (rule 12 in the [testing standards](../standards/testing.md)). **(Target)**
- **A test port shared by worktrees.** Browser and speed tests that bind a fixed port kill each other's servers when two worktrees test at once. Read the port from an environment variable. Locally, derive the default from the worktree path, and keep a fixed port for CI. **(Target)**
- **A debugger port opened by a local Cloudflare runtime.** Wrangler, Miniflare, and workerd open a Worker inspector (port 9229 by default) during prerenders and previews. On shared CI hosts, two jobs collide with `EADDRINUSE`, stopping a build or landing the browser on `chrome-error://chromewebdata/`.

  Turn the inspector off outside `make dev` through one variable across CI `make` targets (such as `WORKER_INSPECTOR=off` or `--inspector-port 0`). Include that variable in the build cache key, and dry-run `make` targets in tests to verify it. **(Target)**

## Supply chain (turn these on when the project has dependencies)

- Pin actions: `gh actions-lock` records each tag's commit in `.github/workflows/actions.lock`; a CI job verifies it. Every action version a workflow uses must be in the lock file, or the workflow fails to start, with no jobs and no clear error.
- Dependabot weekly with a cooldown, and the same minimum release age in your package manager.
- Every audit or licence ignore carries a reason and a review date.
- Workflows that handle untrusted PR code use `pull_request_target` only to read, never to run PR code; pass PR fields through `env:`, never `${{ }}` inside `run:`.
- Build with no secrets; deploy from `main` with the secrets.

## Releases

Cloudflare builds and deploys the app from GitHub (Workers Builds). Every commit on `main` goes live, whatever GitHub's checks say. So merge a pull request only once its checks have passed.

**Settings in the Cloudflare dashboard,** under the Worker `nyc-rentals`, Settings, Builds:

| Setting | Value |
|---|---|
| Repository and branch | `laudebugs/nyc-rentals`, `main` |
| Build command | `pnpm build` |
| Deploy command | `pnpm run release` |
| API token | One with the "Edit Cloudflare Workers" permissions and also D1: Edit. The token that Cloudflare makes by itself lacks D1 |
| Builds for other branches | Off |

`.node-version` picks Node and `packageManager` in `package.json` picks pnpm.

**Who can open the site:** anyone. The owner chose a public site on 2026-12-31. `wrangler.jsonc` turns the `workers.dev` and preview addresses off, so `nyc-rentals.laudebugs.me` is the only address. To limit who can open it later, add a Cloudflare Access application for that address.

**Database changes:** `pnpm run release` applies the new files in `migrations/` to the live database, and then deploys. Last, it applies `migrations-accounts/` to the accounts database, which the first deploy creates ([0005](../decisions/0005-renter-accounts.md)). That runs after the new code is live, so those migrations may only add, and when one fails the release fails with the new code already live. When a migration fails, nothing deploys and the old code stays live. Merging a migration therefore runs it, so review it as a change to the live data. The script is not named `deploy`, because `pnpm deploy` is a command of pnpm itself.

The old code still runs until the deploy ends, and stays when the deploy fails, so a migration may add to the tables but not rename or remove what that code reads.

**Map files:** [hosted-map.md](../guides/hosted-map.md) tells how to upload them. A deploy does not touch them.
