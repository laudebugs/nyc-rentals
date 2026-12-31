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
| `python3 scripts/map/build-styles.py` | Generates light, dark, and high-contrast MapLibre JSON styles into `.wrangler/r2/styles`. The labels use the page's own web font, so there are no glyph files |
| `MAP_ORIGIN=http://localhost:5173/map node scripts/map/upload-styles.mjs --local` | Rewrites `{origin}` and uploads MapLibre styles into the local R2 bucket (`--dry-run` previews without writing) |
| `node scripts/draw-icons.mjs` | Redraws the home-screen icons in `public/` from the logo component; `public/icon.svg` is edited by hand |
| `scripts/map/extract.sh <YYYYMMDD>` | Extracts NYC Protomaps PMTiles (`-74.30,40.48,-73.68,40.93`) via the `pmtiles` CLI |

## Run the app on real data

A fresh checkout has empty tables and no map. `pnpm dev` still opens the app, with a notice in place of the map. To fill both:

1. **Tables:** run the importers in `scripts/ingest/`, then `scripts/ingest/load_d1_local.sh`. Two of them download from NYC Open Data, without a key:
   - `node scripts/ingest/ingest_census_tracts.mjs` gives each building its census tract. Its file loads after the building rows, because loading those clears the tracts. Keep it in the seed folder, and run it again only when that folder is new or the set of buildings changes.
   - `node scripts/ingest/ingest_building_record.mjs --fetch` counts violations, heat complaints and bedbug reports. Without `--fetch` it needs three files that the research folder does not hold, and stops.

   Rebuild seed files made before migration 0007 with `build_seed.mjs` before you load them. The old ones bring back the placeholder owners that it removes.
2. **Streets:** run `OUT=.wrangler/r2/nyc.pmtiles scripts/map/extract.sh <YYYYMMDD>`. The file is about 100 MB.
3. **Styles:** run `python3 scripts/map/build-styles.py`, then the upload command in the table above.
4. **Local bucket:** store `nyc.pmtiles` and each file of `.wrangler/r2/transit/` with `wrangler r2 object put nyc-rentals-map/<name> --local --file <path>`.

The styles name port 5173, so run the dev server there.

## Pin tool versions in one place

Pin runtimes and package managers in a file CI also reads (`.nvmrc`, `rust-toolchain.toml`, `packageManager` in `package.json`), and have `make doctor` verify them.
