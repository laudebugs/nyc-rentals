# Decisions (ADRs)

One file per hard-to-reverse decision. Agents must not assume a decision that is not recorded here.

- **Name:** `NNNN-kebab-title.md`, numbered in order of creation. Numbers are never reused.
- **Title** states the decision, with the reason when short.
- **Status:** `Proposed`, `Accepted (owner, YYYY-MM-DD)`, or `Superseded by NNNN`. A provisional record names the todo whose check can change it.
- **Never rewrite an accepted record.** Add a dated `Amended` bullet under the header for a small change, or write a new record and mark the old one superseded.
- Copy [TEMPLATE.md](TEMPLATE.md). Add a row below in the same PR.

| ADR | Decision | Status | Plan |
|---|---|---|---|
| [0001](0001-record-decisions-as-adrs.md) | Record decisions as ADRs | Accepted | n/a |
| [0002](0002-all-cloudflare-tanstack-start-stack.md) | Run NYC Rentals on Cloudflare Workers with TanStack Start, D1, and R2 | Accepted (owner, 2026-12-31) | [nyc-rentals-app](../plans/nyc-rentals-app.md) |
| [0003](0003-data-scope-and-privacy.md) | Scope D1 to 3+ unit NYC apartment buildings and omit PII | Accepted (owner, 2026-12-31) | [nyc-rentals-app](../plans/nyc-rentals-app.md) |
| [0004](0004-cloudflare-cron-and-access-admin.md) | Run incremental ingestion on Cloudflare Cron Triggers behind Cloudflare Access | Accepted (owner, 2026-12-31) | [nyc-rentals-app](../plans/nyc-rentals-app.md) |
| [0005](0005-renter-accounts.md) | Keep renter accounts in their own D1 database, with Better Auth and Google sign-in | Accepted (owner, 2027-01-02) | [renter-accounts](../plans/renter-accounts.md) |
