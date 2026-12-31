# R1: Bootstrap Cloudflare Workers app skeleton and CI gates

| Field | Value |
|---|---|
| ID | `R1` |
| Status | `done` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D1 and Section 5 |
| Depends on | None |
| ADRs | [0002](../../decisions/0002-all-cloudflare-tanstack-start-stack.md) |
| Branch | `chore/r1-cloudflare-app-skeleton` |
| PR title | `chore(app): bootstrap tanstack start, cloudflare workers, and d1 skeleton` |
| Size | M |
| PR | #6 |

## Goal

Set up the TypeScript app skeleton targeting Cloudflare Workers at `nyc-rentals.laudebugs.me` with Vite + React 19, a D1 binding, CI path rules, and real `Makefile` check/test gates.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D1 defines the all-Cloudflare runtime and `nyc-rentals.laudebugs.me` domain.
- [hosted-map.md](../../guides/hosted-map.md): §2 warns against binding an R2 bucket in `wrangler.jsonc` before the bucket exists, so the `MAP` R2 binding is deferred to `R4`.

## Scope

**In scope:**
- `package.json` (pinned exact dependencies per `project-policy.json`, allowed licences only), `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc` (`D1` binding `DB` and `nyc-rentals.laudebugs.me` route config; no `MAP` R2 binding yet).
- Minimal Worker entrypoint (`src/server.ts`, `src/worker/api-router.ts`) with `/api/health` and JSON 404/405 handling.
- Minimal TanStack Start + React 19 shell (`src/router.tsx`, `src/routes/__root.tsx`, `src/routes/index.tsx`).
- Update `project-policy.json` `ci.paths.code` to include `migrations/**`, `test/**`, `e2e/**`, and root config files.
- Wire `Makefile` `check-code`, `fmt`, and `test` targets plus `.github/workflows/ci.yml` toolchain setup.
- Add ADR (architecture decision record) `0002` for D1 (all-Cloudflare TanStack Start stack) in `docs/decisions/`.

**Out of scope:**
- Data ingestion (`R2`, `R3`), R2 `MAP` bucket and binding (`R4`), building APIs (`R5`), explorer UI (`R6`, `R7a`, `R7b`).

## Target files

| File | Change |
|---|---|
| `package.json` | (new) pinned dependencies and scripts |
| `tsconfig.json` | (new) TypeScript compiler config |
| `vite.config.ts` | (new) Vite + React 19 build config |
| `wrangler.jsonc` | (new) Worker, D1 `DB`, assets, and `nyc-rentals.laudebugs.me` config |
| `src/server.ts` | (new) Cloudflare Worker entrypoint delegating `/api/*` and TanStack Start |
| `src/worker/api-router.ts` | (new) `/api/health` (200/405) and unknown `/api/*` (404 JSON) handler |
| `src/router.tsx` | (new) TanStack Router factory |
| `src/routes/__root.tsx` | (new) root HTML document shell |
| `src/routes/index.tsx` | (new) minimal home route |
| `Makefile` | (edit) wire build, typecheck, lint, dead-code, duplication, and Vitest targets |
| `project-policy.json` | (edit) add `migrations/**`, `test/**`, `e2e/**`, `recipes/**`, and root configs to `ci.paths.code` |
| `.github/workflows/ci.yml` | (edit) enable corepack and install pnpm deps before `make check-code` |
| `docs/decisions/0002-all-cloudflare-tanstack-start-stack.md` | (new) ADR (architecture decision record) for D1 |

## Steps

- [x] Initialize `package.json`, `tsconfig.json`, and `vite.config.ts` with pinned exact versions of React 19, TanStack Start, Vite, TypeScript, Wrangler, Biome, Knip, jscpd, and Vitest.
- [x] Configure `wrangler.jsonc` with `DB` (D1), static assets via `@cloudflare/vite-plugin`, and `nyc-rentals.laudebugs.me` route (leaving `MAP` R2 binding for `R4`).
- [x] Implement `/api/health`, `src/server.ts`, `src/worker/api-router.ts`, and TanStack Start routes (`src/router.tsx`, `src/routes/__root.tsx`, `src/routes/index.tsx`) with Vitest unit tests.
- [x] Update `Makefile`, `project-policy.json`, and `.github/workflows/ci.yml`, and record ADR `0002`.

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| `GET /api/health` | Returns `200 OK` JSON with `{ ok: true }` |
| Unknown `/api/*` route | Returns `404` JSON, not HTML fallback |

## Acceptance criteria

- `make check` and `make test` pass locally and in CI.
- `wrangler dev` serves the React shell and `/api/health`.

## Tests

- Vitest Worker test covering `/api/health` and unknown `/api/*` 404 behavior.

## Verification

```sh
make check
make test
```

## Docs to update

- `docs/decisions/README.md`, `docs/agents/commands.md`, `docs/agents/layout.md`, `AGENTS.md`.

## Risks and open questions

- Creating the remote D1 database and binding `nyc-rentals.laudebugs.me` require owner approval before first CI deploy (`docs/guidelines/stop-and-ask.md`).

## Definition of done

- [x] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [x] Follows the applicable guidelines
- [x] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [x] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [x] `/writing-review` run on any prose
- [x] `make check` and `make test` green
- [x] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added

## Implementation Record

- **Runtime:** TanStack Start (`1.170.1`), TanStack Router (`1.171.0`), React 19 (`19.1.10`), and `@cloudflare/vite-plugin` (`1.72.2`) on Cloudflare Workers (`package.json`).
- **Tooling:** Vite 8, TypeScript 6, Biome, Knip, jscpd, Vitest, and Wrangler 4, pinned exact with 7-day `minimumReleaseAge` in `pnpm-workspace.yaml`.
- **ADR:** Recorded as `0002-all-cloudflare-tanstack-start-stack.md` (`0001` was already taken by the scaffold; `R2`'s ADR shifts to `0003`).
- **Boundary checker fix:** Skipped generated `*.gen.ts` files (TanStack Router's `routeTree.gen.ts`) in `scripts/impact-and-boundaries.mjs`.
- **Verified:** Clean-checkout `rm -f src/routeTree.gen.ts && make ci` (docs, build, typecheck, Biome, Knip, jscpd, boundaries, scaffold tests, Vitest 5/5), `WORKER_INSPECTOR=off pnpm run dry-run` (196.09 KiB gzipped), and live `vite dev` smoke check (`GET /` 200 HTML, `GET /api/health` 200 JSON, `POST /api/health` 405, `GET /api/unknown` 404 JSON).
