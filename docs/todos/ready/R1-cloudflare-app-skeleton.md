# R1: Bootstrap Cloudflare Workers app skeleton and CI gates

| Field | Value |
|---|---|
| ID | `R1` |
| Status | `ready` |
| Plan | [nyc-rentals-app](../../plans/nyc-rentals-app.md), D1 and Section 5 |
| Depends on | None |
| ADRs | None |
| Branch | `chore/r1-cloudflare-app-skeleton` |
| PR title | `chore(app): bootstrap cloudflare workers, vite react, d1, and r2 skeleton` |
| Size | M |
| PR | — |

## Goal

Set up the TypeScript monorepo/app skeleton targeting Cloudflare Workers at `nyc-rentals.laudebugs.me` with Vite + React 19, Wrangler bindings for D1 and R2, and real `Makefile` check/test gates.

## Context

- [nyc-rentals-app.md](../../plans/nyc-rentals-app.md): D1 defines the all-Cloudflare runtime and `nyc-rentals.laudebugs.me` domain.
- [hosted-map.md](../../guides/hosted-map.md): requires React 19+ and a Worker serving `/map/*` from R2.

## Scope

**In scope:**
- `package.json` (pinned exact dependencies per `project-policy.json`, allowed licences only), `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc` (`D1` binding `DB`, `R2` binding `MAP`, route for `nyc-rentals.laudebugs.me`).
- Minimal Worker entrypoint (`src/worker/index.ts`) with `/api/health` and static asset fallback.
- Minimal React 19 shell (`src/web/main.tsx`, `src/web/App.tsx`).
- Wire `Makefile` `check-code`, `fmt`, and `test` targets plus GitHub Actions CI workflow updates.
- Add ADR for D1 (all-Cloudflare stack) in `docs/decisions/`.

**Out of scope:**
- Data ingestion (`R2`, `R3`), map tiles/styles (`R4`), building APIs (`R5`), explorer UI (`R6`, `R7`).

## Target files

| File | Change |
|---|---|
| `package.json` | (new) dependencies and scripts |
| `wrangler.jsonc` | (new) Worker, D1, R2, and `nyc-rentals.laudebugs.me` config |
| `src/worker/index.ts` | (new) Worker entrypoint and `/api/health` |
| `src/web/App.tsx` | (new) minimal React 19 shell |
| `Makefile` | (edit) wire typecheck, lint, and Vitest targets |
| `docs/decisions/0001-all-cloudflare-stack.md` | (new) ADR for D1 |

## Steps

- [ ] Initialize `package.json` with pinned exact versions of React 19, Vite, TypeScript, Wrangler, and Vitest.
- [ ] Configure `wrangler.jsonc` with `DB` (D1), `MAP` (R2), assets directory, and `nyc-rentals.laudebugs.me` custom domain placeholder.
- [ ] Implement `/api/health` and minimal React shell with Vitest unit tests.
- [ ] Wire `Makefile` `check-code` and `test` targets and record ADR `0001`.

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

- Creating remote D1/R2 resources and DNS routes requires owner approval before first CI deploy (`docs/guidelines/stop-and-ask.md`).

## Definition of done

- [ ] Claimed: first commit moved this file `ready/` -> `ongoing/`
- [ ] Follows the applicable guidelines
- [ ] `/code-review` run per `AGENTS.md`; findings and fixes in commit messages
- [ ] If code changed: `write-readable-code` readability review run; findings fixed or explained
- [ ] `/writing-review` run on any prose
- [ ] `make check` and `make test` green
- [ ] Moved `ongoing/` -> `done/` in the last work commit; plan updated; Implementation Record added
