# Sell API access with user accounts, API keys and Stripe

- **Status:** Draft
- **Date:** 2026-12-31
- **Baseline:** `main` at `d9a3188`, inspected 2026-12-31
- **Asked for by:** owner
- **Builds on:** [nyc-rentals-app.md](nyc-rentals-app.md), [0003](../decisions/0003-data-scope-and-privacy.md), [0004](../decisions/0004-cloudflare-cron-and-access-admin.md)
- **Todos:** proposed as `A1` to `A8` in section 5, not yet written

## 1. Goal

Developers sign up, create an API key and read New York building data through a stable, documented API. A free plan covers small use, and paid plans raise the monthly limit. The website stays free and needs no account.

We will know it works when a new user can sign up, make a call, pay through Stripe, see the higher limit apply, cancel, and drop back to the free limit, all without help from us.

**Recommendation:** use Stripe's official SDK (software development kit) for payments, and Better Auth for accounts and keys. Sell the city and census data, and the listings site by site.

## 2. The API is open to everyone today

- `src/worker/api-router.ts` serves nine public data routes under `/api/`. None needs a key.
- `src/worker/visitor-limits.ts` limits each visitor address by the minute. Callers from outside our own pages get 20 requests a minute at each Cloudflare location. At that rate, one address can still make 28,800 requests a day, far more than the Free plan below would allow in a month. A script can also claim to be one of our pages, as that file says.
- The response shapes follow the website's screens, so they change whenever a screen changes. Paying customers need a separate, versioned address.
- The app has no user accounts. Cloudflare Access protects `/admin` for the owner only. Saved buildings live in the visitor's browser (`src/web/state/useShortlist.ts`).
- `nyc-rentals` in D1, Cloudflare's database, holds public data only. The project omits personal data from it on purpose (decision `0003`).
- `/terms` is a glossary. The site has no terms of service and no privacy policy.

## 3. What we found

### Stripe's SDK works on Cloudflare Workers

`stripe` 23.4.0 (MIT) ships a build for Cloudflare's runtime and picks it automatically ([package exports](https://unpkg.com/stripe@23.4.0/package.json)). Older advice to pass a special HTTP client no longer applies.

We ran a throwaway Worker on 2026-12-31 with the production compatibility date, a local D1 database, a made-up key, and no call to Stripe:

| Check | Result |
|---|---|
| Stripe client in the Workers runtime | Uses `fetch` by default |
| Signed webhook, `constructEventAsync` | Accepted; a changed body is rejected |
| Signed webhook, `constructEvent` | Fails, so only the async form may be used |
| Better Auth with the D1 binding passed in directly | Creates its six tables, signs up a user, creates a key |
| Stored API key | Hashed; the plain key is not in the table |
| Checking one key | Valid key accepted, wrong key refused; 4 queries and 1 written row |
| Better Auth, its two plugins and Stripe, bundled | 499 KiB compressed |

Not tested: a real Stripe account, Checkout, sign-in with Google, or anything deployed to Cloudflare.

### Accounts: Better Auth fits this stack best

| Option | Cost | Where users are stored | API keys and Stripe |
|---|---|---|---|
| **Better Auth** 1.7.32 (MIT) | Free, self-hosted | Our D1 | Official plugins for both |
| Clerk | [Free to 50,000 monthly users](https://clerk.com/pricing) | Clerk | Not compared in detail |
| WorkOS | [Free to 1 million monthly users](https://workos.com/pricing) | WorkOS | Not compared in detail |
| Unkey (keys only) | [Free to 1,000 keys and 150,000 requests a month](https://www.unkey.com/pricing) | Unkey | Keys only, and needs a separate account system |

Better Auth keeps everything on Cloudflare, as decision `0002` asks. The cost is that we apply its security updates ourselves. Its [Cloudflare guide](https://www.better-auth.com/docs/guides/cloudflare) adds two rules: read the visitor's address from `cf-connecting-ip`, and do not use Cloudflare KV for its secondary storage.

### Stripe's fees on a small plan

Stripe charges [2.9% + $0.30 per domestic card payment](https://stripe.com/pricing), plus [0.7% for subscriptions](https://stripe.com/billing/pricing). On a $19 plan that is about $0.98, which leaves $18.02 before tax.

Stripe also offers [Managed Payments](https://docs.stripe.com/payments/managed-payments), where Stripe is the legal seller and handles sales tax and disputes. Its fee and our eligibility are not checked yet.

### Not all of our data may be resold

This is our reading, not legal advice.

| Data | What its terms say | Paid API |
|---|---|---|
| NYC Open Data: buildings, violations, complaints, bedbugs, deeds | The city states "[no restrictions](https://www.nyc.gov/opendata/get-started/FAQs)" on use | Yes |
| Census rent paid | Usable; [no implied endorsement, and no false claims about changed data](https://www.census.gov/data/developers/about/terms-of-service.html) | Yes, with credit |
| HUD fair market rents | Terms page did not load | After `A1` |
| MTA transit | Terms page refused our request | After `A1` |
| Citi Bike | [No sale as a stand-alone dataset](https://citibikenyc.com/data-sharing-policy) | No |
| StreetEasy rent medians | Terms page refused our request | No, unless StreetEasy agrees |
| HousingAnywhere listings | [Crawling and scraping prohibited](https://storage.googleapis.com/cdn-housinganywhere-com/pages/terms/terms_en.pdf) (section 5.9, 15 July 2026) | Owner wants it included; conflicts with the terms (D6) |
| Listings from 21 other sites | Not read | Owner wants them included, after `A1` (D6) |

**The HousingAnywhere term affects the site now, before any API.** A daily job copies its listings into our database. The owner decided on 2026-12-31 that the job continues.

### SDKs that we would give to customers

| Option | Finding |
|---|---|
| **`@hey-api/openapi-ts`** 0.99.0 (MIT) | Generates a full TypeScript client, and supports TypeScript 6, which we use. Still before 1.0, so pin the version |
| `openapi-typescript` 7.13.0 + `openapi-fetch` (MIT) | Smaller, but the first declares support for TypeScript 5 only |
| Stainless | [Closing to new projects](https://scalar.com/resources/stainless-wind-down), according to a competitor |
| Speakeasy, Fern | Commercial services, more than one small API needs |

## 4. Decisions

- **D1. Use Stripe's hosted pages.** Checkout takes the payment, and the Customer Portal handles cards, invoices and cancellation. Card numbers never reach our Worker.
- **D2. Sell fixed monthly plans first.** A fixed plan needs no usage reports to Stripe, and customers know their bill. Usage pricing can follow once real demand shows its shape.
- **D3. Use Better Auth with its `api-key` and `stripe` plugins.** Users sign in with Google or a code sent by email. Without passwords, we have none to leak. Cloudflare Email Service [includes 3,000 emails a month](https://developers.cloudflare.com/email-service/platform/pricing/) on the paid Workers plan.
- **D4. Put accounts in a second D1 database.** Restoring the data database to an earlier point would otherwise also undo sign-ups, revoked keys and payments. The split also keeps personal data out of the public dataset. This choice is hard to reverse, so `A2` records it as an ADR (architecture decision record).
- **D5. Sell a new `/api/v1/`, and tighten the website's own `/api/` for outside callers.** `v1` always needs a key and only gains fields. When `v1` opens, outside callers to the website's routes get a far lower limit and a pointer to `v1`; otherwise nobody needs a paid plan. A determined scraper can still pretend to be a browser, so paid plans must sell what scraping lacks: stable fields, documentation and support.
- **D6. Include listings, with a switch for each site (owner, 2026-12-31).** `v1` holds buildings, owners' portfolio sizes, managers and their violation rates, city records, census rents and listings.
  - **Each listing site has its own switch and a recorded reason:** permission given, terms allow it, or the owner accepts the risk. A site without a recorded reason stays off, so one complaint never takes down the rest.
  - **A listing carries facts and a link to the original page:** address, rent, size, dates and source. It leaves out descriptions, photos, and the name and contact of the person who listed it. Some sites carry posts by private people, and decision `0003` keeps such details out.
  - **StreetEasy medians and managers' phone numbers and emails stay out.** Bulk contacts invite spam.
- **D7. Use two limits for each key.** The Worker already uses Cloudflare's [rate limit binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) for visitors, and one more counter stops bursts per key. That binding is approximate and counts per location, so it cannot enforce a paid allowance. One counter per account and month in the accounts database does that. All of an account's keys share the counter, so extra keys give no extra calls.
- **D8. Treat Stripe as the truth about who has paid.** Stripe may send an event [twice or out of order](https://docs.stripe.com/webhooks). The plugin's update handler applies the copy inside the event, so an old event could restore an old plan. After each event we fetch the current subscription from Stripe, and a daily job corrects any difference.
- **D9. Describe `v1` in OpenAPI and generate the rest from it.** The reference page and the TypeScript client come from one file, and a test compares real responses with it.
- **D10. The owner keeps using Cloudflare Access for `/admin`.** A fault in customer accounts then cannot open the admin page.

### Suggested plans

These prices are our opinion, a starting point with no market research behind them.

| Plan | Price a month | Requests a month | Burst a minute |
|---|---|---|---|
| Free | $0 | 1,000 | 30 |
| Developer | $19 | 50,000 | 120 |
| Business | $99 | 500,000 | 600 |

Over the limit, the API answers `429` with the reset date. It never charges extra.

## 5. Order of work

| ID | Work | Needs | Size |
|---|---|---|---|
| `A1` | Read the remaining data terms and those of all 22 listing sites, draft permission requests, and write the terms of service and privacy policy | None | M |
| `A2` | Accounts database, Better Auth, sign-in by Google and email code, account page, delete account | `A1` | M |
| `A3` | `/api/v1/` with OpenAPI and a switch for each listing site, plus a lower limit for outside callers of the website's `/api/` | `A1` | M |
| `A4` | API keys: create, name, revoke, see last use | `A2` | S |
| `A5` | Monthly counter, burst limit, usage shown on the account page | `A3`, `A4` | M |
| `A6` | Stripe in test mode: Checkout, Customer Portal, webhook, daily correction | `A5` | M |
| `A7` | API documentation page and TypeScript client | `A3` | M |
| `A8` | Live launch: real prices, one real payment and refund by the owner | `A1`–`A7` | S |

`A2` and `A3` can run at the same time. After `A5`, a free API can open to a few testers, before any payment exists.

`A6` is done when tests cover a repeated event, an old event that arrives late, a failed payment and a cancellation, and when a test-mode purchase works in a real browser.

New packages must be at least seven days old, by the project's own rule. All 25 packages in the trial have the MIT licence.

## 6. Risks and open questions

### Risks

- **A listing site may object to resale.** It could block us, demand removal or sue. HousingAnywhere is the clearest case, because its terms prohibit the copying itself. Selling the data raises that risk above showing it on a free site. A lawyer should review this before `A8`.
- **Key checks cost four queries and one written row, and the counter adds another.** That suits early traffic. If it becomes slow, a Durable Object per account can hold the counter.
- **We become responsible for personal data.** We store as little as possible: name, email, plan and usage.
- **A deploy can interrupt a request.** Stripe retries a failed webhook, and the daily job catches the rest.

### Questions for the owner

1. For each listing site whose terms prohibit copying, do we ask permission, leave it off, or accept the risk? `A1` brings the list.
2. Is Stripe or our own business the legal seller? Compare the fees before `A6`.
3. Are the suggested plans and prices right?

### Steps only the owner can take

- Open the Stripe account and accept its terms.
- Create the Google sign-in credentials.
- Store the secrets in Cloudflare: Stripe's key and webhook secret, Google's secret, and Better Auth's secret.
- Send the permission requests to the listing sites.
- Approve the terms of service and privacy policy, ideally after a lawyer reads them.

**Next step:** start `A1`. Its list of terms decides which listing sites are switched on at launch.
