# Commands

`make help` is the source of truth. CI runs the same targets, so green locally means green in CI.

| Command | What it runs |
|---|---|
| `make check` | `check-docs` + `check-code` |
| `make check-docs` | `scripts/check-todos.mjs`, `scripts/check-policy.mjs`, `scripts/check-doc-indexes.mjs`, `scripts/check-fact-log.mjs`, `scripts/check-prose.mjs` (5Cs prose & reader-doc ID check), and merge-conflict marker check |
| `make check-code` | Runs TypeScript typecheck, Biome lint, Knip dead-code check, jscpd duplication check, and `scripts/impact-and-boundaries.mjs --check-boundaries` |
| `make check-boundaries` | Enforces `project-policy.json` bundle boundaries, import cycles, and module size budgets |
| `make review-context` | Runs `scripts/review-context.mjs --base <ref> --axis <standards\|spec\|readability\|prose>` to build a token-scoped review bundle |
| `node scripts/withkey.mjs` | Cross-OS secret injector (`keychain`, `secret-tool`, `pass`, `op`, `wincred`) enforcing `-- <cmd>` and `shell: false` |
| `node scripts/impact-and-boundaries.mjs --impact <base>` | Maps changed files through the module dependency graph to affected test targets |
| `make test` | Scaffold script tests, skill tests, and Vitest app tests (`pnpm run test`). `RUN_TODO_TESTS=false` and `RUN_TOOLING_TESTS=false` skip untouched tooling suites in CI |
| `make test-browser` | Builds the app, then runs the Playwright checks in `e2e/` against the catalogue page, in the installed Chrome. `E2E_PORT` changes the port |
| `make todos` | Prints the derived todo board plus triggered/upcoming commitments from `decisions-ledger.jsonl`; `make todos PLAN=bootstrap` prints only that plan's todos, with their files |
| `make gates-review` | Generates `/tmp/gate-studio.html` from `project-policy.json`, `decisions-ledger.jsonl`, and `docs/` rule files |
| `make ci-cancel PR=<n>` | Cancels active GitHub Actions runs on PR `<n>` when `ci.cancelOnReviewFindings` is `true` |
| `scripts/ci-step.sh "<name>" <cmd>` | Wraps a step with collapsible GitHub Actions log groups, `concise`/`verbose`/`debug` verbosity, phase timing, and `$GITHUB_STEP_SUMMARY` rows |
| `node scripts/todo-claim.mjs <status\|claim\|finish> <id>` | Checks global todo claims in under a second, updates todo state folders, and logs holder state |
| `node scripts/worktree-write-request.mjs` | Enforces and logs cross-worktree write-lock permissions per `project-policy.json` |
| `make doctor` | Verifies required tools are installed |
| `make ci` | `check` + `test` + `test-browser`: the whole fast lane |
| `python3 scripts/map/build-styles.py` | Generates light, dark, and high-contrast MapLibre JSON styles into `.wrangler/r2/styles` |
| `MAP_ORIGIN=http://localhost:5173/map node scripts/map/upload-styles.mjs --local` | Rewrites `{origin}` and uploads MapLibre styles into the local R2 bucket (`--dry-run` previews without writing) |
| `node scripts/draw-icons.mjs` | Redraws the home-screen icons in `public/` from the logo component; `public/icon.svg` is edited by hand |
| `scripts/map/extract.sh <YYYYMMDD>` | Extracts NYC Protomaps PMTiles (`-74.30,40.48,-73.68,40.93`) via the `pmtiles` CLI |
| `node scripts/map/build-glyphs.mjs --font "Name:/path/to/font.ttf"` | Generates 256 SDF glyph ranges (PBF) with `fontnik` for self-hosted map labels |

## Pin tool versions in one place

Pin runtimes and package managers in a file CI also reads (`.nvmrc`, `rust-toolchain.toml`, `packageManager` in `package.json`), and have `make doctor` verify them.
