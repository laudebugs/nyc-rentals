# Fact-check: CI speed in four projects

Date: 2026-12-11 · Scope: the `main` branch of Lamina PDF, Drumrolls, Afritech and Build an Agent, read with `git show`, `git grep` and `git log` · Legend: ✅ confirmed · ✏️ corrected · ⚠️ unverified · n/a not a factual claim

- **Totals:** 31 rows: 22 ✅ confirmed, 0 ✏️ corrected, 9 ⚠️ unverified, 0 not factual claims.

| # | Claim | Verdict | Source and reason |
|---|---|---|---|
| S1-1 | Lamina: a job waited 10–59 min for a macOS runner and up to 43 min for `main`'s previous run | ✅ | Lamina `docs/plans/ci-caching.md`, §2 table, read 2026-12-11 |
| S1-2 | Lamina's compile-cache trial: macOS Arm64 +7 % on an exact hit, +18 % on a partial hit, −7 % on a miss | ✅ | Lamina `docs/plans/ci-caching.md`, §2.2 table |
| S1-3 | Lamina removed the compile cache in PR #653 | ✅ | Lamina commit c61dd5a3e, "ci: remove the Rust compile cache, which saved too little (#653)" |
| S1-4 | The trial covered 993 PR runs | ⚠️ | From the research agent's reading; the number was not found by search |
| S1-5 | Only 11 of 59 pushes to `main` finished green while older `main` runs were cancelled | ✅ | Lamina `docs/todos/done/X13-ci-quick-wins.md`, "against 11 of 59 before" |
| S1-6 | WebKit failed 47 of 147 Lamina browser runs in the week of 2026-12-03 | ✅ | Lamina `docs/todos/done/X14a-flaky-reader-e2e.md` |
| S1-7 | Lamina's cache stood at 10.1 GB, and 32 of 49 macOS Arm64 PR runs found no Rust cache | ⚠️ | From the research agent's reading of `ci-caching.md`; not found by search |
| S1-8 | Lamina's macOS x64 leg queued 27–120 min for about 13 min of work | ⚠️ | From the research agent's reading; not found by search |
| S1-9 | Afritech: restoring and saving the pnpm cache cost up to six minutes a job; a warm store installs in under 30 s | ✅ | Afritech `docs/agents/ci-and-release.md`, "No pnpm cache in `setup-node`" (2026-12-09) |
| S1-10 | Afritech's parallel jobs took 8, 8, 4 and 2 min, and the run took 29 min because runners were busy | ✅ | Afritech `docs/todos/done/C11-faster-ci.md`, "The run took 29 min in all, because all five runners were busy" |
| S1-11 | Afritech's drafts pushed `make test` from about 10 to 27 min | ⚠️ | From the research agent's reading of PR #177; not found by search |
| S1-12 | One Afritech host failed 48 % of jobs against 14 % on another | ✅ | Afritech `docs/bugs/ci-runner-flakes-on-shared-host/detail.md`, host table |
| S1-13 | Afritech's inspector fixes were PR #204 (test servers) and PR #398 (every build and preview) | ✅ | Afritech commits 7e456ad5 and 2df918b7 |
| S1-14 | A bare `--force` broke `main`'s Turborepo runs; PR #348 passes `--force=true` | ✅ | Afritech commit 282dc57a, "pass turbo --force=true, so main's forced runs parse (#348)" |
| S1-15 | Afritech replaced exact test counts with ceilings in PR #288 | ✅ | Afritech commit 5f95af15 |
| S1-16 | Git mis-summed Afritech's count edits four times | ⚠️ | From the research agent's reading; not found by search |
| S1-17 | Afritech's admin tests ran `wrangler d1 execute` about 250 times; in-process resets took `make test` from 776–1,308 s to 511 s | ⚠️ | From the research agent's reading of T1 and PR #186; the in-process change itself is confirmed in Afritech `docs/agents/ci-and-release.md` |
| S1-18 | Five of Afritech's host failures were a full disk | ⚠️ | From the research agent's reading of the bug note; not found by search |
| S1-19 | Drumrolls: three workers cut the suite from 673 s to 241–294 s | ✅ | Drumrolls `docs/guides/test_projects.md`, line 19 |
| S1-20 | Drumrolls' successful CI runs fell from 19–30 min to 4–8 min | ⚠️ | From the research agent's `gh run list` reading; not re-run |
| S1-21 | Drumrolls dropped `setup-node`'s pnpm cache because its post step failed every job (PR #374) | ✅ | Drumrolls commit 24009c29 |
| S1-22 | Drumrolls added the CPU architecture to its cache key after x64 caches reached an arm64 runner | ✅ | Drumrolls commit 3508c490, message body |
| S1-23 | Drumrolls hashed one named lockfile instead of a glob (PR #203) | ✅ | Drumrolls commit 75f7ae0b |
| S1-24 | Drumrolls leaked about 20,000 Miniflare temp folders (120 GB) | ✅ | Drumrolls commit 5c97f7b8, message body |
| S1-25 | Drumrolls' batched migrations went from about 5.4 s to 1.7 s per test database | ⚠️ | From the research agent's reading of PR #289; not found by search |
| S1-26 | Build an Agent caches pnpm only in the job that installs everything | ✅ | Build an Agent `.github/workflows/ci.yml`, comment on the changesets job |
| S1-27 | Build an Agent uses no dependency cache in release builds | ✅ | Build an Agent `.github/workflows/release.yml`, line 99 comment |
| S1-28 | Build an Agent runs push CI on `main` only | ✅ | Build an Agent commit ebc21e62 |
| S1-29 | Build an Agent's book build steps after install take under 10 seconds | ✅ | Build an Agent `.github/workflows/book-build.yml`, header comment |
| S1-30 | Lamina, Drumrolls and Afritech each reversed a CI change, as the reversals table lists | ✅ | Commits c61dd5a3e (Lamina), 24009c29 (Drumrolls), 282dc57a and 5f95af15 (Afritech); Lamina X13 for the cancelled runs |
| S1-31 | Drumrolls' runner-picking job ran on GitHub-hosted runners, so when those stopped starting, no job ran; it moved to the self-hosted runner | ✅ | Drumrolls commit ad5c6236, "run the runner selection on the self-hosted runner (#458)" |
