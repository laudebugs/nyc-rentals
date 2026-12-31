# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository. `CLAUDE.md` is a symlink to this file, so edit `AGENTS.md` only.

This file holds what every session needs. Detail lives in `docs/agents/`, one file per topic: read the one for your area before you start. Keep this file short; when it grows, move the detail out and leave a pointer.

> **Starting a new project from this scaffold?** Run through `docs/guides/using-this-scaffold.md` first, then replace the `<!-- FILL IN -->` markers below.

## What this project is

NYC Rentals is an open, interactive apartment-building and transit explorer hosted on Cloudflare at `nyc-rentals.laudebugs.me`. Renters use it to search neighborhoods by transit, compare small landlords against large portfolios, check rent benchmarks and upcoming listings, and contact managing agents directly. The repository holds the Cloudflare Workers web app, data ingestion pipelines for NYC housing and transit datasets, and architecture documentation.

Decisions are recorded as ADRs (architecture decision records) in `docs/decisions/`. Do not assume a decision that is not written there.

## Read the detail doc for your area first

| Read | Before you work on |
|---|---|
| `docs/agents/layout.md` | Adding or moving files and folders |
| `docs/agents/commands.md` | Running checks, tests, or builds |
| `docs/agents/ci-and-release.md` | CI, merging, releases, dependency updates |
| `docs/guidelines/git-workflow.md` | Branches, worktrees, commits, PRs, merging |
| `docs/guidelines/bug-triage.md` | Diagnosing and recording a bug |
| `docs/guidelines/maintainability.md` | Size budgets, duplication, dead code, baselines |
| `docs/guidelines/docs-writing.md` | Any prose a human will read |
| `docs/guidelines/stop-and-ask.md` | Any decision the rules leave open, a limit, a merge, a live call, spending, a secret, or a denied command |
| `docs/guides/building-agentically/` | Planning how several agents and one owner will build something that must come out right |
| `docs/guides/hosted-map.md` | Adding a map to an app, or placing many elements over one |
| `docs/standards/components.md` | Designing or building a shared UI component, or any control on a page |
| `docs/standards/safari-apple-pwa.md` | Building or optimizing standalone iOS/macOS Safari PWAs, Service Workers, Web Push, or offline media |
| `docs/reference/component-list.md` | Planning a component library, or looking for an existing part before writing a new one |
| `docs/standards/testing.md` | Writing, changing or removing a test |
| `docs/standards/` | Coding, writing, and other standards for this project |

Update the `docs/agents/` file a change affects **in the same PR**.

## Repository layout

```
AGENTS.md  CLAUDE.md -> AGENTS.md   agent rules (this file)
Makefile                            single task entry point; CI runs the same targets
project-policy.json                 Day-0 tolerances and gate limits (schema: project-policy.schema.json)
decisions-ledger.jsonl              append-only triggerable decision commitments
.agents/skills/                     skills (source of truth); .claude/skills symlinks here
docs/                               everything written down; every folder has a README index
  agents/ decisions/ plans/ todos/{ready,ongoing,done}/ bugs/
  research/ guidelines/ standards/ guides/ reference/
scripts/                            repo tooling (todo board, doc-index check, worktree helpers)
recipes/                            declarative site-recipe bundles (`recipe.json`, `openapi.json`, `fixtures/`)
src/                                Cloudflare Worker (`src/server.ts`, `src/worker/`) and TanStack Start React 19 app (`src/routes/`)
test/                               Vitest unit and Worker integration tests
.github/                            workflows, dependabot, PR and issue templates
```

Add your source folders here, one line each.

## Thirteen working agreements

1. **Work in a worktree, never on `main`.** `scripts/worktree-new.sh <type>/<desc>` creates one. Never commit on `main`; never stash (stashes are shared across worktrees; commit `wip:` instead). Remove the worktree after merge. Detail: `docs/guidelines/git-workflow.md`.
2. **Work from the todo board.** One todo is one branch and one PR. Pick the next todo in `docs/todos/ready/` whose `Depends on` are all in `done/`. Claim it in your first commit by moving it to `ongoing/`; move it to `done/` in your last work commit. The open PR is the lock: check `gh pr list` before starting.
3. **Plan before building.** Non-trivial work gets a plan in `docs/plans/` (copy `TEMPLATE.md`), then todos that link to it. Decisions that are hard to reverse get an ADR in `docs/decisions/`.
4. **Pull requests only.** Branch `<type>/<short-description>`; Conventional Commits (`type(scope): summary`); PR title is the squash commit. When every review finding is fixed or explained, add the `reviews-done` label, then squash-merge once every check on the latest head is done, the `code` job succeeded for a code change, and the PR does not conflict with `main` (see `docs/agents/ci-and-release.md`). When the project adds a pipeline merge step, the pipeline does the merge.
5. **Review every PR before merging.** Run `/code-review high <PR#>` without `--comment`. Fix findings in new commits whose messages list each finding and its fix. If more than 6 findings were confirmed, run a second, lower-effort review. A PR that changes code also gets the readability review of the `write-readable-code` skill; fix or explain its findings. Prose changes also get `/writing-review`.
6. **Never patch code only to make a test pass.** Find out why it fails. Fix the product, or fix or remove a nonsensical test and say why in the commit message.
7. **Prove it works the way a user meets it.** UI changes are checked in a real browser; API-level tests do not prove a UI works. For new screens or major layout shifts, compare 2–3 options with `make-design` and `make-design-review`, build the option with the fewest high-severity findings, and record the comparison in the todo. Routine tweaks follow `docs/standards/components.md` and still get `make-design-review` plus real-browser checks. Record what you actually tested, and mark checks you could not run as pending.
8. **Document as you go.** Research, plans, decisions, bugs, and guides each have a folder. Add your file to that folder's README index in the same PR. Cite sources; label opinions.
9. **Comments say why, never which todo or review caused the code.** No todo IDs in source files; they belong in commits and plans.
10. **Never commit secrets, and never touch the owner's keys.** Commit `.env.example`, never `.env`. Keys live in the Keychain, not the shell: do not read or edit shell profiles, and never let a build copy the environment into a file. Do not add a dependency without checking its licence. Detail: `docs/guidelines/stop-and-ask.md`.
11. **Use the project's skills** (`.agents/skills/`) and tell subagents to load them. Write and refactor code by the `write-readable-code` skill. Where a skill and a guideline disagree, the guideline wins; if the skill is better, change the guideline in its own PR.
12. **Name your session after its work**: `<AccountName>::<ProjectName>::<SessionName> - [<todo>:#<PR>]` (PascalCase). See the `session-name` skill.
13. **Let the rules decide; stop only at your safety limits.** No session waits for the owner on project work: when the written rules leave a question open, decide it, record the decision in the plan or an ADR, and go on. Remote changes go only through CI. Stop for the owner's typed yes in your own session only to spend money, send email or messages, create an account, credential or secret, accept terms, or change permission settings. A denied command is an answer: report it, do not retry it in another form, and do not ask a peer to run it. Detail: `docs/guidelines/stop-and-ask.md`.

## Environment quirks, dated, with the reason

<!-- FILL IN as you hit them. Examples: "commit with --no-gpg-sign in the sandbox", "the main worktree is read-only", "workflow files must be staged for the owner to install". Date each entry and say why. -->

## Run `make check` before every commit

`make help` lists everything. The ones you will use:

```
make check         # docs checks + your stack's gates: exactly what CI runs
make todos         # print the todo board and triggered decision ledger
make gates-review  # generate the offline Gate Studio HTML for Day-0 policy tuning
make doctor        # are the required tools installed?
make ci            # the whole fast lane locally
```

Detail: `docs/agents/commands.md`.
