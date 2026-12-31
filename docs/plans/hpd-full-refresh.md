# Refresh every building's HPD record each day

- **Status:** In progress
- **Date:** 2026-12-31
- **Baseline:** `main` at `4750972`, inspected 2026-12-31
- **Asked for by:** owner
- **Builds on:** [nyc-rentals-app.md](nyc-rentals-app.md) D12, [ADR 0004](../decisions/0004-cloudflare-cron-and-access-admin.md)
- **Todos:** `R9f`; `make todos PLAN=hpd-full-refresh` prints its state

## 1. Goal

Renters see the violations, heat complaints and bedbug reports that the city published a day or two ago at most, for all 172,630 buildings. We know it works when every row of `building_record` carries the date of the last cron run, and equals what `scripts/ingest/ingest_building_record.mjs` gives for the same city data.

## 2. What the system does today

`src/worker/ingest/hpd-building-record.ts` covers 40 buildings a run, and the cron runs once a day. A full pass takes 4,316 runs, which is over 11 years. Each batch sends three requests to NYC Open Data and scans `buildings` once, because `hpd_building_id` has no index.

## 3. Limits and measurements

**The owner is on Workers Paid.** This is inferred, not read from the account: the load of 2026-12-31 wrote 1.2 million rows in a day, and the free plan stops at 100,000.

From Cloudflare's documentation, read 2026-12-31 ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)):

| Limit on Workers Paid | Value |
|---|---|
| Duration of one cron run | 15 minutes |
| CPU time of one run | 30 seconds by default |
| Memory | 128 MB |
| Subrequests in one run | 10,000 |
| One D1 text value, and one D1 query | 2 MB, and 30 seconds |
| D1 rows read | 25 billion a month included, then $0.001 per million |
| D1 rows written | 50 million a month included, then $1.00 per million |

Measured on 2026-12-31:

| What | Result |
|---|---|
| Open violations, grouped by the city per building and class | 370,869 rows. As one CSV file: 17 MB in 12 seconds |
| Heat complaints of 12 months, grouped per building | 42,025 rows |
| Bedbug reports | 760,815 rows. As one CSV file: 59 MB in 16 seconds |
| The same violations in JSON pages of 50,000 rows | 8 requests of 3 to 75 seconds, because the city groups everything again for each page |
| A run that reads the CSV files, in Cloudflare's local runtime | 112 seconds |
| The same run in Node | About 3 seconds of CPU time, in a heap of 72 MB |
| Violation rows whose status changed since the day before | 14,202, in 3,119 buildings |
| Writing a building whose values did not change | 4 written rows with a plain upsert (the table and 3 indexes), 1 when only the dates are written |

## 4. Decisions

### D1: How does the pipeline cover all buildings in a useful time?

- Decided: 2026-12-31. Affects: `R9f`.

| Option | Time for a full pass | City requests per pass | D1 use per pass | Problem |
|---|---|---|---|---|
| A. Many batches of 40 per run | 1.2 to 6 hours of batches, so 5 to 24 full runs | 12,948 | 745 million rows read | Exceeds the 15-minute limit. A daily pass would read 22 billion rows a month, close to the included amount |
| B. A more frequent cron, one batch each | 3 days at one run a minute | 12,948 | 745 million rows read | Same load as A, a log row every minute, and still days behind |
| C. Only rows that changed since the last run | Minutes | Tens | Small | A changed row does not show which building it left, heat complaints leave the 12-month window without a change, and a missed run leaves a gap |
| **D. The whole city in one run** | **One run, about two minutes** | **3** | **About 1.4 million rows read, 173,000 written and 4 more for each changed building** | A failed request costs that day's refresh |

- Choice: D. It is the only one that is complete every day. The other options save work that the city already does cheaply: it groups 2.9 million violations into 371,000 rows by itself. It also matches rows as the importer does, because it holds every building at once.
- The cron stays daily, because the city updates these datasets daily (bedbugs monthly). No limit or price changes.
- A daily pipeline is now due 23 hours after its run started. It was due 24 hours after its run ended, so the next day's cron came just too early, and the pipeline ran every other day. A manual run no longer moves the due time.
- An index on `hpd_building_id` is not needed, because a run reads `buildings` once.

### D2: How does it read the city's answers?

- Decided: 2026-12-31. Affects: `R9f`.
- Options: A. JSON pages of 50,000 rows; B. one CSV file per dataset, handled while it arrives.
- Choice: B. A was built first and gave the right values, but it took five minutes and used 111 MB of heap, too close to the limit of 128 MB. B fits in 72 MB, and all rows of a dataset come from one moment.

### D3: What does a run write?

- Decided: 2026-12-31. Affects: `R9f`.
- Options: A. upsert every row; B. write the counts only where they changed, then the dates for all.
- Choice: B. It writes about 5 million rows a month in place of 21 million. The owner's other projects share the 50 million that the plan includes.

## 5. Order of work

| Todo | Scope | Depends on | Size |
|---|---|---|---|
| `R9f` | Refresh all buildings in each daily run | `R9c` | M |

## 6. Risks and open questions

- **A slow day at the city.** Each request may take three minutes. A run that fails is not marked as done, so the next day's cron starts it again. All city rows arrive before the first write, so a failed download changes nothing. A dataset that is empty, or holds less than half of what the table holds, counts as a failure too. A smaller gap would go unnoticed until the next run.
- **Growth.** The heap grows with the number of buildings, not with the number of city rows.
- **Managers' violation rates.** `entity_violation_rates` comes from the same counts, but only the importer fills it, so it falls behind the buildings.
- **Not proved on Cloudflare.** The measurements come from a laptop. The first cron run after the merge shows the real duration on `/admin`.
