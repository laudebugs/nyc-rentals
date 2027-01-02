# 0005: Keep renter accounts in their own D1 database, with Better Auth and Google sign-in

- **Status:** Accepted (owner, 2027-01-02)
- **Date:** 2027-01-02
- **Plan:** [renter-accounts.md](../plans/renter-accounts.md)

## Context

Renters asked for alerts by email and for saved buildings on every device. Both need an account, so the site holds personal data for the first time. [0003](0003-data-scope-and-privacy.md) keeps such data out of the public dataset. The plan for paid API access, in pull request 44, also needs accounts.

## Decision

1. **A second database, `nyc-rentals-accounts`, holds everything about a person.** Its migrations live in `migrations-accounts/`. No table of the public database names a person.
2. **Better Auth runs the sign-in, inside our Worker.** It is MIT-licensed. Google is the only way in, and we ask for a name and an email address only. The app opens three of its addresses (start, return and sign out) and shuts the rest.
3. **We keep no key to the Google account, no picture and no network address.**
4. **Each part stays off until the owner sets its secrets.** Without Google's keys the site offers no account. Without a sending address the alerts run and no email goes out.
5. **The paid API uses this account system** when it is built, instead of a second one.

## Consequences

- The release migrates both databases. The accounts database has no id in `wrangler.jsonc`: the first deploy creates it, and later ones find it by name.
- Accounts migrate after the deploy, because the database may not exist before it. For some seconds new code can meet old tables, so a migration there may only add.
- Changing `BETTER_AUTH_SECRET` signs everyone out.
- `/api/account*`, `/api/auth/*` and `/api/email/stop` must never be stored by a cache.
- A change to what we keep must change the privacy policy, `src/web/pages/PrivacyPage.tsx`, in the same pull request.
