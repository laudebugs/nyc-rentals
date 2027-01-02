# N6: Check accounts and alerts on the live site

| Field | Value |
|---|---|
| ID | `N6` |
| Status | `ready` |
| Plan | [plan](../../plans/renter-accounts.md) |
| Depends on | `N1` |
| ADRs | [0005](../../decisions/0005-renter-accounts.md) |
| Branch | `docs/accounts-live-check` |
| PR title | `docs(accounts): record the live check` |
| Size | S |
| PR | — |

## Goal

Know that sign-in, sync and email work for a real person, and not only in tests.

## Context

The owner's steps in the [plan](../../plans/renter-accounts.md) come first. Before them the live site offers no account.

## Steps

- [ ] The release created `nyc-rentals-accounts` and applied its migration.
- [ ] Sign in with Google on an iPhone and on a computer. A building saved on one shows on the other.
- [ ] Make an alert, and get an email the morning after a new home appears. Look in the spam folder too.
- [ ] Press "Unsubscribe" in Gmail. The account page says that the emails are stopped.
- [ ] Download the data, then delete the account.
- [ ] Look at the daily totals on `/admin`, and at the CPU time of the send job in Cloudflare.

## Acceptance criteria

Each step is ticked with its date, or has a bug in `docs/bugs/`.

## Definition of done

- [ ] The plan records the result and is `Done`
