# N1: Renter accounts, alerts and a synced list

| Field | Value |
|---|---|
| ID | `N1` |
| Status | `done` |
| Plan | [plan](../../plans/renter-accounts.md) |
| Depends on | None |
| ADRs | [0005](../../decisions/0005-renter-accounts.md) |
| Branch | `claude/loving-brown-hdvl6m` |
| PR title | `feat(accounts): add accounts, email alerts and a synced list` |
| Size | L |
| PR | — |

## Goal

A renter signs in with Google, sees their saved buildings on every device, and hears by email when a new home fits a search.

## Scope

**In scope:** sign-in, sync, alerts, the morning email, the account page, the stop page, the privacy policy, totals on `/admin`, visit counts.

**Out of scope:** notifications on the phone, another way to sign in, paid API access.

## Target files

| File | Change |
|---|---|
| `migrations-accounts/`, `src/worker/accounts/` | (new) the database, sign-in, sync, alerts and email |
| `src/web/account/`, `src/web/pages/AccountPage.tsx` | (new) the account in the browser |
| `src/web/pages/PrivacyPage.tsx`, `src/web/pages/StopEmailsPage.tsx` | (new) |
| `wrangler.jsonc`, `package.json` | the second database, email, the second Cron Trigger, the release |

## Edge cases (must be covered)

| Input | Expected |
|---|---|
| Both sides hold the same building with different notes | Both notes stay |
| Somebody else signs in on the same browser | The first person's list leaves, and is not sent to the second |
| A source fails, and its homes vanish for a day | No email when they come back |
| The send job runs twice | One email |
| A mail scanner opens the stop link | Nothing stops |

## Tests

`test/worker/accounts/`, `test/web/list-owner.test.ts`, `e2e/account.spec.ts`.

## Definition of done

- [x] `make check`, `make test` and `make test-browser` green
- [ ] `/code-review` run per `AGENTS.md`, once there is a pull request
- [x] Plan updated; Implementation Record added

## Implementation Record (2027-01-02)

The tests go through the whole Google sign-in with a stand-in for Google's server. The built Worker also ran on this machine with a made-up person on two browsers: save on one, see it on the other, make three alerts, undo a removal, sign the other device out, delete the account.

Not checked, because each needs the owner's keys: a real Google sign-in, a real email, and the creation of the accounts database by the first deploy, which we only read in Wrangler's source. Also not checked: a real iPhone and a screen reader. `N6` holds these.
