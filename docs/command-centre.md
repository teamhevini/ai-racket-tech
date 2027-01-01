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
- **Visitors.** Who comes to the public site, before they have an account: here now, visitors, visits, page views, time on site, where they come from, which pages they see, and how many go from visit to string setup to account to paid. Tap a source, country, device or browser to see only those people. See "How visits are counted" below.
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

## How visits are counted

10IS counts its own visits. The browser side is `client/src/lib/visits.ts`, the server side `server/visits/`, and the numbers come from `server/admin/visitors.ts`. Umami still runs next to it as a cross-check. We don't read Umami here because ad blockers often stop it, it can't leave out our own visits by account, and it can't tell which visits ended in a setup or an account. Counting starts on the day this goes live; there is no history before that.

- **Visitor.** One person on one UTC day. Someone who comes back on another day counts again, because nothing we keep could recognize them. So a 30-day figure is higher than the number of different people.
- **Visit.** Ends after 30 minutes away. Opening a different tagged link also starts a new visit, so each ad gets its own credit. Leaving to pay at Stripe and coming back is the same visit.
- **Time on site.** The middle visit: half were longer, half shorter. Only counts while the page is on screen, and stops after 5 minutes without a touch, scroll or key.
- **Left after one page.** Visits with one page and no setup or new account.
- **Here now.** Visitors seen in the last 5 minutes.
- **Compared with the period before.** Cut off at the same moment, so a day that is half over is compared with half of the day before. Hidden when the earlier period starts before counting did. When the earlier number is under 30, the change is shown as a count.
- **From visitor to paid.** Visited, started the string setup, got their strings, made an account: all on the same day, each step needs the one before. Members who were already logged in are left out. Paid counts those same accounts through Stripe payments, also when they paid later; plans given by an admin don't count.
- **Source.** A `utm_` tag wins, then the site that linked to us. "Typed in or unknown" is everything that came without either, including links in texts and some apps. A return visit on the same day without a source keeps the first one.
- **Country.** From the browser's time zone. There is no IP lookup.
- **Left out.** Known bots, browsers run by a program, every visit while logged in as admin, and every visit from a browser that has logged in as admin (it keeps a mark in its storage, `10is-team`). The page shows how many were left out.
- **Warning.** The page says so when no visit has come in for at least 12 hours, or longer on a quiet site.

To track an ad or post, give its link its own tag, for example `https://10is.app/?utm_source=instagram&utm_medium=paid&utm_campaign=jan-ad-1`. Lowercase, no spaces.

## Privacy

- **Visits.** No cookies, IP addresses or user ids. A visitor is a hash of IP address and browser with a random salt for that day (`visit_salts`), and the salt is deleted about an hour after the day ends. Pages are stored as names from `shared/site-pages.ts`, so ids, claim codes and reset links never reach the database. An account keeps its kind of source, the day and whether it got a setup first (`users.signup_visit`), and no link to the visit.

- **Location.** We store city, state and ZIP only. These come from what the player types on their account page or into the stringer search. "Use my location" is rounded to the nearest ZIP centre and the coordinates are dropped. IP addresses and coordinates are never stored. A location the player entered themselves is never overwritten by a search.
- **What admins never see.** The dashboard never reads or returns password hashes or payment details. `tests/admin-security.test.ts` checks every admin route for both.
- **Unsubscribe links.** These are HMAC-signed, so they need no login and reveal nothing. Unsubscribes from people without an account, such as outreach lists, are recorded too.

## Checking the numbers

For Visitors, the check reads the raw visits and counts them one by one. `tests/visitors.test.ts` builds a known day and compares every number.

**Setup → Numbers check** recounts every dashboard figure with plain SQL (independent of `server/admin/facts.ts`) and compares it with what the dashboard API returns, for Home over three ranges and for every section. It also checks that the same number agrees across sections, for example app bookings on Home, Markets and Engagement, or MRR on Home, Revenue and Investors. It only reads. The same check is at `GET /api/admin/cc/reconcile` (admin only), and `tests/admin-reconcile.test.ts` runs it against test data on every test run.

10IS admins' own activity (searches, saved rackets, signups) never counts in any figure.
