# Testing standards

Scope: what a test proves, at which level, and the budgets that keep `make test` fast. Active project budgets (`testing.maxSuiteMinutes`, `testing.e2eScope`, `testing.requireA11y`, `testing.maxNewBrowserTestsPerPr`) live in `project-policy.json`. It covers every suite `make test` runs. It does not cover what to test in a feature: the feature's todo says that. `AGENTS.md` takes precedence.

A test suite that only grows gets slow, and a slow suite gets skipped. These rules keep each test cheap and keep every new test visible in review. They come from a December 2026 audit of one web app's suite, which used Vitest and Playwright. There, one browser test cost as much time as a thousand unit tests. Four changes to slow setup cut its run from about 13 minutes to about 5 without removing a test, and the rules below then kept repeats out.

## 1. Ownership

| Concern | Source of truth (file) | Maintenance boundary |
|---|---|---|
| The rules | this file | Change a rule in its own PR, with the reason |
| Test counts per level | <!-- FILL IN, e.g. `scripts/test-budget.json` --> | Changed in the PR that adds or removes a test |
| The count check | <!-- FILL IN, e.g. `scripts/check-test-budget.mjs`, run by `make check-code` --> | Fails when a branch changes a count without changing the baseline by the same amount |
| Fixture and database access from browser tests | <!-- FILL IN: one shared helper --> | The only way a browser test touches test data |

**Fill in the levels.** Name your stack's levels from cheapest to dearest, with one example file each. A typical web project has: pure logic (unit), code that queries or writes a database (integration), a route called directly through its handler (status, headers, redirects), and a real browser (end to end).

## 2. Rules

### Pick the level

1. **Test a behaviour at the lowest level that can fail for the right reason.** Pure logic gets a unit test. A query or a write gets an integration test against a real or in-memory database. A route's status, headers, feed or redirect gets a test that calls the route's handler. Use a browser only for what needs a browser. **(Target)**
   *Reason: a browser test costs seconds, and a unit test costs milliseconds.*
2. **A browser test is required for, and limited to:**
   - one happy path per form or button;
   - an accessibility scan per page type and state;
   - keyboard and focus behaviour;
   - reflow at the phone width;
   - the fallback without JavaScript.

   Each UI change gets its page loaded and its control used once in a real browser (`AGENTS.md` agreement 7). Prove a validation branch, an error message, or the database state after a write at a lower level, and do not repeat it in the browser. **(Target)**
   *Reason: agreement 7 says API-level tests do not prove a UI works. It does not say the UI must re-prove the API.*
3. **One behaviour, one level.** Before you add a test, search the level below for the same rule. If a test there already proves it, the new test asserts only the wiring. A PR that adds a browser test names, in its description, the lower-level test of the same rule, or says none exists. **(Target)**
   *Reason: in the audit, most browser tests repeated a rule a lower level already proved, and each repeat passed, so none stood out.*
4. **Test shared access control once.** Test a check that keys on the path, such as an admin login, in one place, not once per page behind it. **(Target)**

### Keep each test cheap

5. **A test never starts a process per test.** Reset fixtures and read the database through a shared in-process helper. A test file that only reads resets once. A browser test proves a write by what the page shows, and by one query at most. **(Target)**
   *Reason: in the audit, about 250 command-line starts made up 7 to 12 minutes of the browser phase.*
6. **Run a browser test on several screens only if its result can differ by width, theme or touch.** Assertions on text, attributes, status codes and headers run once. Tag them so the runs for other screen sizes skip them (in Playwright, one project per size). **(Target)**
7. **Cases that differ only in data are one table.** Use your runner's table form (`test.each`, parametrize, a loop that names the failing case). A check generated per data file is one test that reports every offender. **(Target)**
8. **No waits over 100 ms, and no wall-clock assertions.** Code that sleeps or times out takes its clock or delay as a parameter, and the test passes a fake one. **(Target)**
   *Reason: waits add up on every run, and timing assertions fail on busy shared runners.*
9. **Build expensive fixtures once per file, and load the full seed data in one file only.** A test that needs the full seed joins that file. **(Target)**

### Keep the suite honest

10. **A test of repository tooling runs only when that tooling changes.** Product tests run on every code PR. CI runs the tests of `scripts/` and `.agents/skills/` only when a PR changes the tooling they test, the `Makefile` or `ci.yml`, and always on `main`. The todo tooling is its own suite, so a change to another skill leaves its tests out (see [CI and release](../agents/ci-and-release.md)). **(Current)** in the scaffold's CI; keep it when you add your own tooling.
11. **Tests leave with their code, and small test files join a sibling.** Deleting or replacing code deletes its tests in the same PR. A test must never be the only caller that keeps an export alive. A new test file with fewer than five tests joins a sibling file unless it needs its own database state. **(Target)**
    *Reason: each test file has a start-up cost, and the dead-code check ([maintainability](../guidelines/maintainability.md)) cannot see code that only tests call.*
12. **A count that changes without its baseline fails the build; time is reported, never asserted.** **(Target until the count check is wired.)**
    - **Count check.** Keep a baseline file of test counts per level, plus the number of test files that start processes. A check in `make check-code` fails when a branch changes a count by a different amount than it changes the baseline. So a PR that adds a browser test edits the baseline in the same diff, where a reviewer sees it. This follows "Baselines that only shrink" in [maintainability](../guidelines/maintainability.md), with a raise allowed when the diff shows it.
    - **Per PR.** Add at most 3 new browser tests, and at most 10 s to `make test`, unless the PR description says why.
    - **Whole suite.** Keep `make test` within `project-policy.json` `testing.maxSuiteMinutes` (4 minutes here) and the browser phase under 2.5 minutes, with no single test over 5 s. Turn on the runners' slow-test reports (Playwright's `reportSlowTests`, Vitest's `slowTestThreshold`, pytest's `--durations`). CI prints each phase's duration. Durations are reported, never asserted, because shared runners vary.

**Why the count check compares a branch with its own base.** Two PRs that each change a count can merge one after the other, and leave `main`'s baseline behind. So on a branch, the check asks only whether the branch changed each count and the baseline by the same amount, measured from where it left `main`. On `main` it only warns, and a small PR brings the baseline up to date.

## 3. Budgets and bounds

| Budget | Measured by | Last measured |
|---|---|---|
| Test counts per level | <!-- FILL IN: the count check --> | <!-- FILL IN: date and commit --> |
| `make test` within `testing.maxSuiteMinutes` (4 minutes here) on a quiet runner | CI's `make test` step | <!-- FILL IN --> |
| Browser phase under 2.5 minutes | CI's phase timings | <!-- FILL IN --> |
| No single test over 5 s | the runners' slow-test reports | <!-- FILL IN --> |
| At most 3 new browser tests and 10 s added per PR, unless the PR says why | review | |

## 4. Change checklist

Adding a test:

1. Find the lowest level that can fail for the right reason (rule 1). Search that level for the rule first (rule 3).
2. Write a browser test only for what rule 2 lists. In the PR description, name the lower-level test of the same rule, or say none exists.
3. Use a table for cases that differ only in data (rule 7). Pass a fake clock instead of waiting (rule 8).
4. Run the count check, and change the baseline by the amount it reports.
5. Over the per-PR budget (rule 12)? Say why in the PR description.

Removing a test: name the test that still covers its rule in the commit message, and lower the baseline in the same PR.

Fixing a failing test: follow `AGENTS.md` agreement 6. Find out why it fails before you change the test or the code.

## 5. Verification

```sh
make check   # includes the count check, once wired
make test    # the slow-test reports name any test over 5 s
```
