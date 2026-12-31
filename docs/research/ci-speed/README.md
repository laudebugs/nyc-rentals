# Four projects saved more CI time by running less than by caching

- **Status:** Done · **Date:** 2026-12-11 · **Evidence as of:** December 2026
- **Method:** one read-only agent per project read its `main` branch: workflows, Makefile and build configs, CI docs, todos, plans, bug notes and commit messages, plus Actions run times through `gh`. Nothing was run. The key numbers were then checked against the files; see [fact-check-ci-speed.md](fact-check-ci-speed.md).
- **Projects:** Lamina PDF (Rust and TypeScript), Drumrolls (Cloudflare Workers, Vitest), Afritech (Astro on Cloudflare, Turborepo, Playwright) and Build an Agent (TypeScript, pnpm, no Turborepo or Nx).

Every one of these projects tried to make CI faster in late 2026, and their records show the same surprise. Waiting for runners cost more than computing, and caches often cost more than they saved. Lamina's compile cache made macOS builds slower on a hit, and Afritech's dependency cache took up to six minutes a job to restore and save. The savings that held came from running fewer jobs, from measuring before tuning, and from fixing what made tests slow. The scaffold now carries these lessons as rules in [CI and release](../../agents/ci-and-release.md).

## Waiting cost more than computing

Lamina measured first, and its survey set the pattern. On 2026-11-12, a job waited 10–59 minutes for a macOS runner, while compiling took 1.5–4.3 minutes on a cache hit. Afritech found the same after it split tests into parallel jobs: the jobs took 8, 8, 4 and 2 minutes, but the run took 29, because the runners were busy.

Drumrolls profiled before it tuned, and the profile showed real-database test files running one at a time. Three workers then cut its suite from 673 s to 241–294 s, and successful CI runs fell from 19–30 minutes to 4–8. So the first step on any slow pipeline is a table of where the wall-clock time goes, queueing included.

## Running less saved the most

All four projects saved time by not starting work whose result could not change. Their methods differ in what they key on:

- **Changed paths and the dependency graph.** Lamina flags each job group from `cargo xtask changes`, and Afritech reads its workspace graph in `scripts/ci-areas.mjs`. Both run everything when in doubt and on every push to `main`.
- **Draft state.** Afritech's drafts pushed a shared runner's `make test` from 10 to 27 minutes, so code jobs now run only on ready PRs.
- **A pass on the same inputs.** Lamina hashes the desktop app's inputs and saves an empty cache entry for each job that passes; a later run with the same hash skips the job.
- **A slower lane.** Lamina moved macOS x64 builds to the nightly run, because that job queued 27–120 minutes for 13 minutes of work. Build an Agent runs its full verify nightly and real-API runs only when the owner starts them.
- **One run per commit.** Drumrolls stopped running CI on `main` pushes that its deploy workflow already checked, and Build an Agent stopped running CI on scratch branches.

A path filter pays only when the job is slow and its inputs are straightforward to list. Build an Agent chose no filter for its book and docs builds for that reason. Their steps after install took under 10 seconds, and a filter that missed one file would let a broken PR through.

## Caches paid only after a measurement said so

Four projects added caches, and three of them removed or rebuilt one. Lamina wrote its keep-or-remove rule before a trial of a Rust compile cache: "a third faster". Over 993 PR runs, macOS Arm64 compiled 7 % slower than before the trial on an exact hit and 18 % slower on a partial hit. Only on a miss was it faster, by 7 %, so Lamina removed the cache.

The other two projects rebuilt a dependency cache. Afritech replaced `setup-node`'s pnpm cache with a store kept warm on each runner's disk, and install fell to under 30 seconds. Drumrolls kept `setup-node`'s pnpm cache behind its own `node_modules` cache as a fallback. The cache-restored jobs never created a pnpm store, so the fallback's post step failed every job after all real work had passed. Drumrolls dropped the fallback.

The caches that stayed follow five rules:

- **Save from `main` only.** GitHub's 10 GB cache limit evicted Lamina's `main` caches while every open PR kept its own 320 MB store. In one week, 32 of 49 macOS Arm64 PR runs found no Rust cache.
- **Key on the OS, the CPU architecture and one named lockfile.** Drumrolls restored x64 native binaries onto an arm64 runner until it added the architecture. A `**/pnpm-lock.yaml` glob walked `node_modules` symlinks on a self-hosted runner and failed at random.
- **Declare every input of a result cache.** Afritech's Turborepo cache lists environment variables such as `WORKER_INSPECTOR` among its inputs, and browser results are never cached.
- **Keep caches out of release and untrusted jobs.** Build an Agent installs from scratch in release, deploy and SDK-update jobs, so a tampered store never reaches `main`.
- **Give each thing one cache.** Build an Agent caches pnpm only in the job that installs everything, and Drumrolls' two layers broke CI.

## Shared runners need unique ports, paths and limits

Drumrolls ran its CI on a self-hosted Mac from 2026-10-18, and Afritech moved to self-hosted Macs when GitHub stopped starting its hosted jobs over billing. A self-hosted runner here means a machine the team owns, which runs several jobs at once and keeps its disk between jobs. On a self-hosted runner, two jobs that use the same fixed port or folder break each other.

Afritech hit three such collisions. Its jobs shared a pnpm store, a Playwright browser folder and the Cloudflare Worker inspector's debugger port. Its first inspector fix covered the test preview but missed the build's prerender, and builds kept failing with `EADDRINUSE` until a second fix turned the inspector off in every `make` target CI runs.

Load mattered too, because a busy self-hosted runner slows every job on it. One Afritech machine failed 48 % of its jobs against 14 % on another, and the busy Drumrolls Mac broke Vitest's default 5-second timeouts. Both projects capped parallel workers.

Self-hosted runners also keep what tests leave behind. Drumrolls leaked about 20,000 Miniflare temp folders (120 GB) before one temp root per run fixed it, and five of Afritech's failures were a full disk. Afritech now records the machine's state when a job fails: sleep, memory, disk and port holders. Self-hosting has a security cost as well: PR code runs as the runner's user, which held Afritech's Cloudflare login.

## Slow tests came from process starts and missing cleanup

The test-side savings came from removing repeated work, not from faster hardware. Afritech's admin tests called `wrangler d1 execute` about 250 times a run, at over 2 seconds each. Writing the SQLite file in-process cut a reset to about 7 ms and `make test` from 776–1,308 s to 511 s.

Other projects removed different repeated work. Drumrolls and Afritech both sent database migrations as one batch, cutting about 5.4 s to 1.7 s per Drumrolls test database. Build an Agent's 7-minute hang came from a stub server left open when a test threw, and a `try`/`finally` fixed it. Flaky tests cost time too: WebKit failed 47 of 147 Lamina runs in one week, about 30 Mac-hours. Afritech and Build an Agent found the real cause of their flakes, a COOP header and a proxy bug, before keeping any retry.

## Five changes were reversed

| Project | Tried | Reversed because |
|---|---|---|
| Lamina | A Rust compile cache (sccache on R2) | Slower on macOS hits; missed its pre-agreed bar |
| Lamina | Cancelling `main`'s older runs | Only 11 of 59 pushes finished green, and 50 Mac-hours went to cancelled runs |
| Drumrolls | `setup-node`'s pnpm cache as a fallback | Its post step failed every job restored from the other cache |
| Afritech | A bare `--force` on `main`'s Turborepo runs | It swallowed the task name, so every `main` run failed while PRs passed |
| Afritech | Exact test counts edited in every PR | Merge conflicts, and git mis-summed the edits four times; replaced by a ceiling |

## What the scaffold took, and what it left

The rules in [CI and release](../../agents/ci-and-release.md) take the stack-neutral lessons: measure the wait first, run less, cache only after a measurement, and give each job on a self-hosted runner its own ports and paths. The rule on the Worker inspector's debugger port goes in through its own [pull request](https://github.com/laudebugs/scaffold/pull/17). Tool-specific fixes stay in their projects: sccache settings, Turborepo's `--force=true`, Lighthouse throttling and apt mirror retries.

One lesson conflicts with the scaffold. Rule 12 of the [testing standards](../../standards/testing.md) asks each PR to edit an exact count baseline, which is what Afritech abandoned for a ceiling about 10 % above `main`. The owner should decide whether to change that rule.

## What was not verified

- The agents' readings are partial. A practice a project follows without writing it down is missing here.
- Run times from `gh run list` are wall-clock and include queueing.
- Nothing here ran a pipeline, so no saving was reproduced in this repository.
- Nine of the 31 logged claims rest on the agents' reports alone, and the log marks them ⚠️.
