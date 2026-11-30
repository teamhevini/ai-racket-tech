# 10IS Command Centre

A private, Shopify-admin-style dashboard for running 10IS, at **`/admin`**.

## Logging in

| Where | URL | Account |
|---|---|---|
| Production | https://10is.app/admin | `contact@hevini.com` with your existing password (any account with admin access works) |
| Preview | the preview service URL + `/admin` | `admin@example.com` / `demo-tennis-2026` (created only by the preview demo seed) |

Signed-out visitors see a log-in screen and non-admin accounts see "no access". The page itself
holds no data: every number comes from `/api/admin/cc/*`, which checks admin access on the server
for each request.

## Sections

- **Home.** Headline cards with sparklines for the chosen range, each compared with the period of equal length just before it. Below them: a live strip, the signups trend, accounts by type, where new accounts are, and the latest signups.
- **Customers.** Every signup with account type (player, stringer or shop, string brand, racket brand, retailer), plan, home area and email preferences. You can filter, search and export to CSV. Each account has a page with its activity timeline.
- **Markets.** A US map plus state, city and ZIP breakdowns of players, shops, bookings and stringer searches. It also shows:
  - which areas are growing;
  - **"players but no shop yet"**, which is the call list for signing up shops.
- **Revenue.** MRR and ARR, plan mix and MRR movements (new, expansion, contraction, churn, reactivation). It lists upgrades and cancellations and checks the plan log against Stripe.
- **Engagement.** Daily, weekly and monthly active accounts, plus AI setups, the booking funnel, saved rackets, restring reminders and stringer searches.
- **Email.** Subscribers, sends and unsubscribes by category and source. It also has:
  - a mailing-list CSV in which every row carries its own unsubscribe link;
  - a way to record "please remove me" replies.
- **Investors.** One clean page covering the trailing 12 months: growth, CMGR, monthly active accounts, MRR, retention cohorts and marketplace liquidity. Print it or save it as a PDF, or download a CSV.
- **Setup.** The launch checklist, brand verification and member roles (the old `/admin` page).

## Definitions

- **Customers.** All accounts except 10IS admins.
- **Active account.** An account that did something dated in the period: signed up or logged in, got an AI setup, saved a racket, logged a restring, booked, searched for a stringer, or had a booking land in its shop queue.
- **MAU.** Distinct active accounts in the last 30 days. **DAU/MAU** is average daily actives divided by MAU.
- **MRR.** Monthly recurring revenue at list price. Annual plans count as 1/12 of the price, and lifetime and free plans add nothing. MRR is replayed from the plan log (`plan_events`). Paid plans that predate the log count from signup at list price, as virtual "baseline" events, so nothing is written to old data. When Stripe is configured, the Revenue page also compares this figure with Stripe's active subscriptions.
- **MRR movements.** These follow Stripe's roll-forward: start + new + reactivation + expansion − contraction − churn = end.
- **CMGR.** (end ÷ start)^(1/months) − 1.
- **Retention cohort.** Accounts that signed up in a month, and the share of them active in each later month.
- **Liquidity.**
  - Active players per active shop.
  - Booking rate: app bookings ÷ active players.
  - Fill rate: bookings accepted or later ÷ bookings decided.
  - Shop utilisation: the share of shops with at least one booking in the month.

## Privacy

- **Location.** We store city, state and ZIP only. These come from what the player types on their account page or into the stringer search. "Use my location" is rounded to the nearest ZIP centre and the coordinates are dropped. IP addresses and coordinates are never stored. A location the player entered themselves is never overwritten by a search.
- **What admins never see.** The dashboard never reads or returns password hashes or payment details. `tests/admin-security.test.ts` checks every admin route for both.
- **Unsubscribe links.** These are HMAC-signed, so they need no login and reveal nothing. Unsubscribes from people without an account, such as outreach lists, are recorded too.

## Checking the numbers

**Setup → Numbers check** recounts every dashboard figure with plain SQL (independent of `server/admin/facts.ts`) and compares it with what the dashboard API returns, for Home over three ranges and for every section. It also checks that the same number agrees across sections, for example app bookings on Home, Markets and Engagement, or MRR on Home, Revenue and Investors. It only reads. The same check is at `GET /api/admin/cc/reconcile` (admin only), and `tests/admin-reconcile.test.ts` runs it against test data on every test run.

10IS admins' own activity (searches, saved rackets, signups) never counts in any figure.
