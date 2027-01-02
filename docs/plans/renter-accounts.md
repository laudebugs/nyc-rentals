# Give renters accounts, email alerts and a list that follows them, and count visits

- **Status:** In progress. `N1` is built and waits for the owner's steps; `N6` is the live check
- **Date:** 2027-01-02
- **Baseline:** `main` at `bf396d1`, inspected 2027-01-02
- **Asked for by:** owner
- **Builds on:** [nyc-rentals-app.md](nyc-rentals-app.md) (D8 kept accounts out of v1; this plan brings them in), [0003](../decisions/0003-data-scope-and-privacy.md), [0004](../decisions/0004-cloudflare-cron-and-access-admin.md), and the plan for paid API access in pull request 44
- **Design:** five clickable screens in the owner's private canvas, [NYC Rentals account page](https://claude.ai/artifact/8uSpPu9CQHTGUd7HbCeaAQ)
- **Todos:** `N1` and `N6`

## 1. Goal

A renter signs in with Google, and the saved buildings of the phone appear on the computer. The renter turns a search into an alert, and hears by email the next morning when a new home fits. The site stays free and open without an account.

We will know it works when a person can save on one device and see it on another, get an email about a home that was new that day, stop the emails with one press, and delete the account, all without help from us.

## 2. What the system does today

- **No accounts.** Saved buildings, notes and months live in the browser's `localStorage` (`src/web/state/useShortlist.ts`). Cloudflare Access protects `/admin` for the owner only.
- **No tracking.** The code holds no analytics, and the live home page loads only the app's own script (checked 2027-01-02). We do not know how many people visit.
- **Searches already live in the address.** `src/web/explorer/search.ts` and `src/web/affordable/search.ts` read and write every filter there, so an alert can store that address.
- **The data changes once a day.** The Cron Trigger starts at 07:00 UTC, which is 2 am in New York in winter.
- **Newness is known for listings only.** `listings` has `first_seen`. `affordable_pathways` has no such day, and no table keeps an earlier rent.
- **No privacy policy.** `/terms` is a glossary.

## 3. What we found

| Part | Finding |
|---|---|
| Sign-in | Better Auth 1.7.32 (MIT) ran with D1 in a throwaway Worker on 2026-12-31, as pull request 44 records. Its Google sign-in is not tested yet |
| Google's review | Apps that ask only for name and email [need no full verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification). Showing our name and logo on Google's screen needs a [brand check](https://developers.google.com/identity/verification/authentication-verification), which usually takes 2 to 3 business days |
| Email | Cloudflare Email Service includes [3,000 emails a month, then $0.35 per 1,000](https://developers.cloudflare.com/email-service/platform/pricing/). Writing to people outside our own account needs the paid Workers plan |
| Visits | Cloudflare Web Analytics is [free and uses no cookies, local storage or fingerprints](https://blog.cloudflare.com/privacy-first-web-analytics/). We found no current page that says it can count our own events |

With 3,000 emails included, about 100 people can get one every day before the first charge.

## 4. Decisions

- **D1. Google is the only way in at first.** It needs no passwords and no sign-in emails. The paid API plan adds a code by email later, on the same system. We ask Google for name and email only, never for access to Gmail.
- **D2. Share one account system with the paid API.** Both plans need Better Auth and a second D1 database, `nyc-rentals-accounts`, so that personal data stays out of the public dataset and a restore of one does not undo the other. Whichever plan starts first builds it. `N2` records it as an ADR (architecture decision record).
- **D3. The account adds, and never blocks.** Saving, searching and comparing keep working without one. We offer an account where it helps: on the Saved page, and after a search.
- **D4. Signing in merges; it never overwrites.** Buildings from the browser join those of the account. When both hold the same building, the later change wins, and two different notes are kept one below the other. This needs a time of change on every saved building, which the browser's list lacks today. Signing out leaves the list in that browser, and says so.
- **D5. An alert is a saved search.** It stores the filters, a name and whether it is on. There are three kinds: a building search, an affordable search for a household, and "a home opens in a building you saved".
- **D6. Each alert remembers what it has sent.** A table holds the alert, the home and the rent we last told the person. A home that is not in it is new, and a lower rent is a drop. This needs no change to the public tables, and it stops a second email about the same home. The first run fills the table and sends nothing, so a new alert does not start with 31 old homes.
- **D7. At most one email a day, with every alert in it.** The person picks every morning or every Monday. Nothing new means no email. Faster alerts would promise what a daily refresh cannot give.
- **D8. Every email can be stopped without signing in.** It carries a link for all emails and the header that lets Gmail show its own "Unsubscribe" button. The link opens a page with one button, because mail scanners open links by themselves.
- **D9. Keep little, and delete it all.** We hold name, email, alerts, saved buildings and notes. A household's income can be part of an alert, so the page says what we hold. "Delete my account" removes everything at once, and "Download my data" gives a file.
- **D10. Count visits with Cloudflare Web Analytics.** It needs no cookie banner for storage, because it stores nothing. For what people do, the Worker adds to plain daily totals, such as alerts made or emails sent, with no person attached. We do not add Google Analytics.
- **D11. Emails wait for the refresh.** The send job starts after the day's pipelines end, and a failed source never counts as "no homes". Sent rows are written per person, so a repeated run sends nothing twice.

### The design

The page opens with the alerts, because changing them is why people come back. Devices and the account follow below.

- **Chosen:** one page, where the title says what is on ("3 alerts are on") and each alert shows what it found lately.
- **Rejected:** a settings page with tabs for profile, notifications and security. It hides the one useful thing behind a tab, and most of its settings have no use here.
- **Placement:** a button beside the theme at the top. The bar at the bottom of a phone already has its five pages.

The names, homes and counts in the screens are samples.

## 5. Order of work

| ID | Work | Needs | Size |
|---|---|---|---|
| `N1` | Privacy policy, visit counts, accounts, the synced list, alerts and the morning email | None: each part stays off until its secrets exist | L |
| `N6` | Live check: two devices, a real email, stop, delete | `N1`, the owner's steps | S |

The plan first split `N1` into five todos. The owner asked for all of it at once on 2027-01-02, so one branch holds it.

### What changed while building

- **The send job has its own Cron Trigger**, every 10 minutes from 11:00 to 11:50 UTC, instead of following the pipelines. The runs share the work and retry what failed.
- **The first deploy creates the accounts database**, so the owner does not have to.
- **The alert form shows how many homes match now**, and not how often the search matched lately, because we hold no history of matches.
- **An alert can follow up to 500 homes, and a person can have 10 alerts.**

Tests must cover: a merge with the same building on both sides, one person who asks for another person's alert, a repeated send job, a source that failed that day, and a stop link that was changed by hand.

## 6. Risks and open questions

- **Alerts are only as good as the daily sources.** HousingAnywhere, several large landlords, lotteries and re-rentals refresh daily. Much of the other data was loaded by hand, and nothing new appears there. The alert form shows how many homes match now.
- **Emails can land in spam.** A new sending domain has no history. Start with a few people, and watch bounces.
- **Sign-in makes cached pages risky.** A page that shows an account must never be stored for the next visitor. `N2` needs a test for that.
- **We become responsible for personal data.** The policy should have a lawyer's eye before many people sign up.

### Steps only the owner can take

Add every value as a **secret** of the Worker (Cloudflare > Workers > `nyc-rentals` > Settings > Variables and Secrets). A deploy replaces plain variables set there, and keeps secrets.

1. Read and approve the privacy policy at `/privacy`.
2. In Google Cloud, create the consent screen and a web client with the redirect address `https://nyc-rentals.laudebugs.me/api/auth/callback/google`. Store `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and a random `BETTER_AUTH_SECRET`. Accounts open once all three exist.
3. In Cloudflare Email Sending, add the sending domain, and confirm the paid Workers plan. Store `ALERTS_EMAIL_FROM`. Emails start the next morning.
4. In Cloudflare Web Analytics, add the site with the JS snippet, and store its token as `WEB_ANALYTICS_TOKEN`.

### Questions for the owner

1. Are emails enough, or do you also want notifications on the phone itself? On an iPhone those work only after the person adds the site to the Home Screen, so they are left for later.
2. Which address should the emails come from? We suggest `alerts@nyc-rentals.laudebugs.me`.

**Next step:** the owner's steps, then `N6`.
