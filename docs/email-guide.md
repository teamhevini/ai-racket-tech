# 10IS email guide

Every email 10IS sends comes from **10IS by Hevini &lt;contact@hevini.com&gt;**, and replies land in the contact@hevini.com inbox. This guide sets that up and turns on the hevini.com codes: the **member code** that Pro and Club members get, and the **welcome code** every new sign-up gets. Nothing here needs code.

> **Status (3 Dec 2026):** hevini.com is verified in Resend and `RESEND_API_KEY` is set in production. **`COMPANY_POSTAL_ADDRESS` must be set in Railway** before any welcome or weekly email goes out: without it the programme stays paused (US law requires a postal address in marketing email). Reminders and booking emails don't need it.

## What gets sent

| Email | Who | When | Unsubscribe |
|---|---|---|---|
| Welcome + personal hevini.com code (members see their member code instead of the welcome code) | New players and stringers who ticked the sign-up box (different versions) | Within a minute of signing up | Tips & weekly |
| **Your Hevini member code** | Pro, Club, Lifetime and early Pro members | When their member code starts working: after upgrading, when a monthly plan unlocks it, when hevini.com switches codes on, and on the yearly replacement | None: it's part of their paid plan |
| Player follow-ups: add your racket → log your last restring + reminders → book your stringer | Players who ticked the box | Days 2, 5 and 11 | Tips & weekly |
| Stringer follow-ups: share your booking link (or set up your shop) → log walk-ins → your own bag | Stringers who ticked the box | Days 2, 5 and 11 | Tips & weekly |
| Weekly string check: each racket's string health, what's due; for stringers, the shop's week. Members get a reminder of their member code; free members a line about it | People who ticked the box from 3 Dec 2026 on, **only if something is due or the shop was busy** | Thursdays from 8am New York time | Tips & weekly |
| Your reminders are off (once) | Players who ticked the box, saved a racket before 28 Dec 2026, never logged a restring and have reminders off | Only when you press send in **/admin → Email** | Tips & weekly |
| Restring reminder | Players with reminders on | The day strings are due | Reminders |
| Booking updates | Players and walk-ins | Accepted / ready / declined | (transactional) |

Rules the programme follows on its own:
- **Never twice.** Every email has a unique key in the database; a second run, a retry or a crash can't send it again. Resend also refuses a repeat of the same key for 24 hours.
- **At most one marketing email a day.** A follow-up or weekly email waits (or skips the week) if the person got another one in the last day.
- **Follow-ups are skipped** when the person has already done what the email asks (e.g. they already added a racket).
- **Missed emails are dropped, not bunched up.** If the server was down for days, people don't get three emails at once.
- **Consent:** the sign-up box ("Email me setup tips, a weekly string check and member offers…") starts ticked. The welcome series goes to people who joined from 1 December 2026 with it ticked. The weekly email goes only to people who ticked it from 3 December 2026, when it got that wording; earlier ticks were for "occasional product news". Change the date with `WEEKLY_CONSENT_FROM`.
- Brand managers and demo accounts get none of the marketing emails.
- Every email except booking updates has Gmail/Yahoo/Apple Mail's **one-click unsubscribe** (it stops all 10IS email) and an "Unsubscribe" link at the bottom that opens the preferences page, no login needed. Members can also switch "Tips and weekly string check" and reminders on or off in **Account → Reminders**. Every send and unsubscribe shows up in **/admin → Email**.

**The look** follows the app (`docs/design/redesign/DESIGN.md`) and lives in `server/email/layout.ts`: light gray page, white cards, the phone's own font, the red bird with "10IS" as real text, and one red button per email. It has its own dark mode and reads the same with images blocked. The bird is `client/public/email/mark.png`; emails already in inboxes load it from 10is.app, so never move or delete that file.

See every email with sample data: sign in as admin and open `/api/admin/emails/preview/player-welcome` (also `player-welcome-member`, `player-add-racket`, `player-reminders`, `player-stringer`, `stringer-welcome`, `stringer-share-link`, `stringer-walk-ins`, `stringer-own-bag`, `player-weekly`, `player-weekly-member`, `stringer-weekly`, `member-code`, `reminder`, `booking-accepted`, `booking-ready`, `booking-declined`, `walk-in-ready`, `password-reset`, `contact-request`, `reminders-on`). `/api/admin/emails` shows how many of each have been sent or skipped, and how many codes of each kind are live.

---

## Part 1 — Let Resend send as hevini.com (30 minutes, then wait for DNS)

hevini.com's DNS is at **GoDaddy** and its mailbox is **Microsoft 365**. You are only **adding** three records. Do not change or delete anything that's there, especially:
- the **MX** record `hevini-com.mail.protection.outlook.com` (your inbox),
- the **TXT** record `v=spf1 include:secureserver.net -all` (your existing SPF). Never add a second `v=spf1` record on `@`: two SPF records break both. Resend doesn't need it; its SPF lives on `send.hevini.com`.

### 1. Add the domain in Resend
1. https://resend.com → **Domains** → **Add domain** → type `hevini.com` → region **North Virginia (us-east-1)** → Add.
2. Resend shows a table of records. Keep this tab open.
3. Leave **Enable receiving** switched **off**. Turning it on asks for an MX record on `@` that would pull mail away from your Outlook inbox. Add the records by hand (below) rather than with Auto configure, so nothing else on hevini.com changes. **Done for hevini.com on 2 Dec 2026.**

### 2. Add the records in GoDaddy (by hand)
GoDaddy → **My Products** → next to hevini.com click **DNS** → **Add New Record**, once for each row. Copy the values from Resend's table (the DKIM value is unique to you; the others are shown here so you know what to expect).

| # | Type | Name (Host) | Value | Priority | TTL | What it does |
|---|---|---|---|---|---|---|
| 1 | **TXT** | `resend._domainkey` | the long `p=MIGfMA0GCSq…` value from Resend | – | 1 hour | **DKIM**: signs every email so inboxes know it's really from hevini.com |
| 2 | **CNAME** | `send` | `send.forge.rmta.net` | – | 1 hour | **SPF** and bounces, on `send.hevini.com` so your inbox is untouched |
| 3 | **CNAME** | `rsend` | `rsend.forge.rmta.net` | – | 1 hour | Resend's second sending record |

GoDaddy adds `.hevini.com` to the name itself: type only `resend._domainkey`, `send` or `rsend`.

**DMARC is already set up** (`_dmarc` TXT: `v=DMARC1; p=none; rua=mailto:contact@hevini.com`). Leave it for now. Once mail has been flowing for 2–4 weeks and the daily DMARC report emails show everything passing, tighten it by editing that record to `v=DMARC1; p=quarantine; rua=mailto:contact@hevini.com`. That stops anyone else sending email pretending to be hevini.com.

### 3. Verify
1. Back in Resend → **Verify DNS records**. Usually minutes, up to a few hours. All three rows turn green.
2. Check from Terminal if you like: `dig +short TXT resend._domainkey.hevini.com` should print the DKIM value.

### 4. API key and Railway
1. Resend → **API Keys** → **Create** → name `10is-production`, permission **Sending access**, domain **hevini.com** → copy the `re_…` key into your private note.
2. Railway → production → **ai-racket-tech** → **Variables**:

| Variable | Value |
|---|---|
| `RESEND_API_KEY` | the `re_…` key |
| `COMPANY_POSTAL_ADDRESS` | Hevini Sporting's postal address, e.g. `Hevini Sporting, 123 Main St, Suite 4, City, ST 12345` (US law requires one in marketing emails; a PO box is fine) |
| `REMINDER_FROM_EMAIL` | leave it as `10IS by Hevini <contact@hevini.com>`, or delete it: this version always sends from contact@hevini.com (rename with `EMAIL_FROM`) |

3. Wait for the restart, then open **/admin → Launch setup**: "Emails from contact@hevini.com" and "Postal address" should be green ticks.

### 5. Test it
1. Sign up on 10is.app with a personal Gmail address (e.g. you+test1@gmail.com).
2. Within a minute you should get **Welcome to 10IS, ...** from *10IS by Hevini*.
3. In Gmail open it → ⋮ → **Show original**: SPF, DKIM and DMARC should each say **PASS**.
4. Next to the sender name Gmail shows **Unsubscribe**. That's the one-click unsubscribe working.
5. Reply to it: the reply arrives in the contact@hevini.com inbox.

Good to know: emails sent through Resend don't appear in Outlook's *Sent* folder; Resend → **Emails** is the log. Optional but worth it: add hevini.com to **Google Postmaster Tools** (postmaster.google.com) to watch your spam rate. Keep it under 0.1%.

---

## Part 2 — Turn on the hevini.com codes (30 minutes)

There are two kinds of code, each hanging off **one** discount in Shopify, so your Discounts page shows two tidy entries and every order traces back to a 10IS member:

| | Member code | Welcome code |
|---|---|---|
| Who | Pro, Club, Lifetime and early $4.99 Pro members | Every new sign-up |
| Looks like | `10IS-MEMBER-K7M4QX` | `10IS-K7M4QX` |
| Worth | **$20 off every order of $100 or more** | **$10 off a first order of $50 or more** |
| Uses | Every order while they're a member, up to 12 per code (a fresh code every year) | Once |
| Stops | When their plan ends: 10IS deletes it in Shopify | Never (it's single-use anyway) |

10IS adds each code to Shopify, checks it works, and only then shows or emails it. **Why dollars, not a percentage:** Shopify can't cap a percentage discount without Shopify Plus or a paid app, so a 10% code on a three-racket order would have no limit. $20 off is its own cap.

**hevini.com is currently password-protected** (Online Store → Preferences → Password protection). Until you finish Part 2, members see "Coming soon" on their account page and the pricing page says "Starts when hevini.com opens". Every code waits safely in 10IS. The moment the Shopify settings below are in Railway, waiting codes are pushed to Shopify and members get their "Your Hevini member code" email within about 5 minutes. **So do Part 2 on the day the store opens**, not before.

### 1. Create the two discounts in Shopify

> **Done on 2 December 2026.** Both discounts exist in the hevini.com store, exactly as below, tagged `10IS`:
> - **10IS members**: discount ID **`1396850327692`** (for `SHOPIFY_MEMBER_DISCOUNT_ID`)
> - **10IS welcome**: discount ID **`1396850425996`** (for `SHOPIFY_WELCOME_DISCOUNT_ID`)
>
> Their hidden parent codes are random and never given out; they aren't written here. Skip to step 2. The settings below are kept for reference, or for re-creating them.

Shopify admin → **Discounts** → **Create discount** → **Amount off order**. Do this twice.

**A. "10IS members"**
- **Method:** Discount code. **Code:** something nobody will guess, e.g. `10IS-MEMBERS-PARENT-X8Q4ZM`. This first code is never given to anyone; 10IS adds the real ones.
- **Discount value:** **Fixed amount**, **$20.00**.
- **Minimum purchase requirements:** **Minimum purchase amount ($)**, **$100.00**.
- **Customer eligibility:** All customers. (The code itself is the key. Restricting to a customer segment would need every member's email in Shopify, and Shopify only re-checks segments once the buyer types their email at checkout.)
- **Maximum discount uses:**
  - **"Limit number of times this discount can be used in total": tick it, enter 12.** On a discount with many codes Shopify applies this to **each code separately** (Shopify's developer docs: "the maximum number of times that each code can be redeemed"), so it means 12 orders per member code. Check it in step 4.
  - **"Limit to one use per customer": leave it unticked.** Members use their code on every order.
- **Combinations:** leave all unticked (no stacking with the welcome code or any other discount).
- **Active dates:** start today, no end date.
- **Save.** Then look at the address bar: `…/discounts/1234567890`. Copy that number: it's the **member discount ID**.

**B. "10IS welcome"** (if you already made a "10IS welcome" discount with 15% off, edit it to match this instead of making a new one)
- **Method:** Discount code. **Code:** e.g. `10IS-WELCOME-PARENT-Q2W7RT`.
- **Discount value:** **Fixed amount**, **$10.00**.
- **Minimum purchase requirements:** **$50.00**.
- **Customer eligibility:** All customers.
- **Maximum discount uses:** tick **"Limit number of times this discount can be used in total"** and enter **1** (each welcome code works once), and tick **"Limit to one use per customer"**.
- **Combinations:** none. **Active dates:** start today, no end date.
- **Save** and copy the number from the address bar: the **welcome discount ID**.

*Low-margin items:* every discounted order still makes Hevini money as long as what's in it has a gross margin of at least 23% (see `docs/b2b-plan.md`, section 5). If some products sell below that, make a collection of everything else and use **Amount off products → Specific collections** instead, with **"Only apply discount once per order"** ticked (otherwise Shopify takes $20 off every item).

### 2. Give 10IS permission to add and delete codes
Shopify's current way is an app in the **Dev Dashboard** (skip if you made it already for the welcome codes; the same app and permissions cover both):
1. Shopify admin → **Settings** → **Apps** → **Develop apps** → **Build apps in Dev Dashboard** (or go to dev.shopify.com).
2. **Create app** → name `10IS codes`.
3. **Configuration / Access scopes** → Admin API: tick **`write_discounts`** and **`read_discounts`** → release a version.
4. **Install** it on the hevini store.
5. App **Settings** → copy the **Client ID** and **Client secret** into your private note.
6. Shopify admin → **Settings** → **Domains**: note your `something.myshopify.com` address.

### 3. Railway variables
| Variable | Value |
|---|---|
| `SHOPIFY_STORE_DOMAIN` | `something.myshopify.com` |
| `SHOPIFY_CLIENT_ID` | from step 2 |
| `SHOPIFY_CLIENT_SECRET` | from step 2 |
| `SHOPIFY_MEMBER_DISCOUNT_ID` | the member discount number from step 1A |
| `SHOPIFY_WELCOME_DISCOUNT_ID` | the welcome discount number from step 1B |
| `HEVINI_DISCOUNT_PERCENT` | **delete it** if it's there; the amounts now live in the app (`HEVINI_PERK` in `shared/tiers.ts`) |

/admin → Launch setup → "hevini.com member codes" and "hevini.com welcome codes" turn green.

### 4. Check it (10 minutes, with a test card or a real small order you refund)
1. **Member code:** in /admin → Users, set a test account to Pro. Within 5 minutes its **Account → Plan & billing** shows a member code marked **Active**, and its inbox gets "Your Hevini member code".
2. Shopify → Discounts → **10IS members** → **Codes**: the same code is listed.
3. On hevini.com, a $100+ cart takes $20 off with the code; a $90 cart doesn't.
4. **Usage limit:** on the code's row, Shopify shows uses out of 12. If instead the discount page says "12 uses total" across all codes and a second member's code is refused after the first is used twelve times, untick the limit (step 1A): everything else still works.
5. **Losing it:** set the test account back to Free. Within 5 minutes the code disappears from Shopify's Codes list and is refused at checkout. Set it to Pro again: a **new** code appears; the old one stays refused.
6. **Welcome code:** sign up a new test account. The welcome email has a **$10 off your first order** block; the code works once on a $50+ cart.

### 5. See what 10IS sells for Hevini
- Shopify → **Analytics → Reports → "Sales by discount"**: every `10IS-…` code with its orders and revenue. Member codes start `10IS-MEMBER-`.
- Shopify → Analytics → sessions by UTM: `utm_source=10is`, campaigns `10is-welcome`, `10is-welcome-reminder`, `10is-member`, `10is-member-code`, `10is-weekly`.
- `/api/admin/discount-codes.csv` (signed in as admin): every code with its kind, status (live / revoked), the member it belongs to, and any Shopify error.

### Refunds and cancellations
- A member who cancels keeps Pro (and the code) until the end of the period they paid for; then Stripe ends the subscription and 10IS deletes the code.
- If a member's card fails, their code is paused (deleted in Shopify) and their account says why; once Stripe collects the payment they get a fresh code by email.
- If a code can't reach Shopify for more than 10 minutes, the member sees "Delayed" and `/api/admin/discount-codes.csv` shows Shopify's error in the `error` column.
- **A refund in Stripe doesn't end the plan by itself.** When you refund someone, also **cancel their subscription immediately** in Stripe; 10IS then deletes their code within minutes. A refunded Lifetime purchase: set the account to Free in /admin.
- If a code ever needs killing by hand (say it's posted on Reddit), delete it in Shopify → Discounts → 10IS members → Codes, then set the member to Free and back to their plan in /admin: they get a fresh code.

---

## Changing things later
| Want to… | Do this |
|---|---|
| Change the weekly day or time | Railway: `WEEKLY_EMAIL_DAY` (0 Sunday … 4 Thursday … 6 Saturday), `WEEKLY_EMAIL_HOUR` (0–23), `EMAIL_TIMEZONE` (e.g. `America/Los_Angeles`) |
| Change the sender's display name | Railway: `EMAIL_FROM=Hevini <contact@hevini.com>` |
| Change the wording | `server/email/templates.ts` (all copy is in that one file); preview with `npx tsx script/render-email-previews.ts` |
| Pause the welcome series and weekly email | Railway: `EMAIL_PROGRAM_PAUSED=1` (reminders and booking emails keep going). Delete it to resume. |
