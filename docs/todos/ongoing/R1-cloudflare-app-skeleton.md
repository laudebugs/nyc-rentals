# R1: Bootstrap Cloudflare Workers app skeleton and CI gates

| Field | Value |
|---|---|
| ID | `R1` |
| Status | `ongoing` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D1 and Section 5 |
| Depends on | None |
| ADRs | None |
| Branch | `chore/r1-cloudflare-app-skeleton` |
| PR title | `chore(app): bootstrap cloudflare workers, vite react, and d1 skeleton` |
| Size | M |
| PR | — |

## Goal

Set up the TypeScript app skeleton targeting Cloudflare Workers at `nyc-rentals.laudebugs.me` with Vite + React 19, a D1 binding, CI path rules, and real `Makefile` check/test gates.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D1 defines the all-Cloudflare runtime and `nyc-rentals.laudebugs.me` domain.
- [hosted-map.md](../../guides/hosted-map.md): §2 warns against binding an R2 bucket in `wrangler.jsonc` before the bucket exists, so the `MAP` R2 binding is deferred to `R4`.

## Scope

**In scope:**
- `package.json` (pinned exact dependencies per `project-policy.json`, allowed licences only), `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc` (`D1` binding `DB` and `nyc-rentals.laudebugs.me` route config; no `MAP` R2 binding yet).
- Minimal Worker entrypoint (`src/worker/index.ts`) with `/api/health` and static asset fallback.
- Minimal React 19 shell (`src/web/main.tsx`, `src/web/App.tsx`).
- Update `project-policy.json` `ci.paths.code` to include `migrations/**`, `test/**`, and `e2e/**`.
- Wire `Makefile` `check-code`, `fmt`, and `test` targets plus `.github/workflows/ci.yml` toolchain setup.
- Add ADR (architecture decision record) `0001` for D1 (all-Cloudflare stack) in `docs/decisions/`.

**Out of scope:**
- Data ingestion (`R2`, `R3`), R2 `MAP` bucket and binding (`R4`), building APIs (`R5`), explorer UI (`R6`, `R7a`, `R7b`).

## Target files

| File | Change |
|---|---|
| `package.json` | (new) pinned dependencies and scripts |
| `tsconfig.json` | (new) TypeScript compiler config |
| `vite.config.ts` | (new) Vite + React 19 build config |
| `wrangler.jsonc` | (new) Worker, D1 `DB`, assets, and `nyc-rentals.laudebugs.me` config |
| `src/worker/index.ts` | (new) Worker entrypoint and `/api/health` |
| `src/web/main.tsx` | (new) React 19 root mount |
| `src/web/App.tsx` | (new) minimal React 19 shell |
| `Makefile` | (edit) wire typecheck, lint, and Vitest targets |
| `project-policy.json` | (edit) add `migrations/**`, `test/**`, `e2e/**` to `ci.paths.code` |
| `.github/workflows/ci.yml` | (edit) install pnpm/node deps before `make check-code` and `make test` |
| `docs/decisions/0001-all-cloudflare-stack.md` | (new) ADR (architecture decision record) for D1 |

## Steps

- [ ] Initialize `package.json`, `tsconfig.json`, and `vite.config.ts` with pinned exact versions of React 19, Vite, TypeScript, Wrangler, and Vitest.
- [ ] Configure `wrangler.jsonc` with `DB` (D1), static assets, and `nyc-rentals.laudebugs.me` route (leaving `MAP` R2 binding for `R4`).
- [ ] Implement `/api/health`, `src/web/main.tsx`, and `src/web/App.tsx` with Vitest unit tests.
- [ ] Update `Makefile`, `project-policy.json`, and `.github/workflows/ci.yml`, and record ADR `0001`.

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

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
