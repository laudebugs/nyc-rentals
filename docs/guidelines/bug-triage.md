# Bug triage

Work in this order. Do not skip to the fix.

1. **Reproduce it the way the user meets it.** Not the unit test: the real flow.
2. **Tell slow from stuck.** Wait, then measure.
3. **Measure every stage before guessing.** Timings, counts, sizes.
4. **Log every failure, including the expected ones.** A swallowed error is the next bug.
5. **Look for two definitions of one thing.** Most "impossible" bugs are two sources of truth disagreeing.
6. **Fix the cause, not the symptom.**
7. **Prove the fix with impact-scoped verification.** Add a regression test that fails without the fix. Then list affected targets with `node scripts/impact-and-boundaries.mjs --impact origin/main` and run those commands instead of unrelated suites.
8. **Run a retroactive rule sweep when an undefined rule caused the bug.** Encode the missing rule in docs or a script, sweep the codebase for existing violations, fix or baseline them, and log the sweep in `resolution.md`.
9. **Record it** in `docs/bugs/<symptom>/` (`detail.md`, `resolution.md`) and add the index row.

## Report back in five answers

Answer five questions, in order: what was wrong, why (with numbers), what changed, how it was checked, what is left.

## Never patch to pass a test

Never patch code only to make a test pass. Find out why it fails.
