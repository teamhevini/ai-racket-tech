# 10IS email guide

Every email 10IS sends comes from **10IS by Hevini &lt;contact@hevini.com&gt;**, and replies land in the contact@hevini.com inbox. This guide sets that up and turns on the hevini.com welcome codes. Nothing here needs code.

> **Status (3 Dec 2026):** hevini.com is verified in Resend and `RESEND_API_KEY` is set in production. **`COMPANY_POSTAL_ADDRESS` must be set in Railway** before any welcome or weekly email goes out: without it the programme stays paused (US law requires a postal address in marketing email). Reminders and booking emails don't need it.

## What gets sent

| Email | Who | When | Unsubscribe |
|---|---|---|---|
| Welcome + personal hevini.com code | New players and stringers who ticked the sign-up box (different versions) | Within a minute of signing up | Tips & weekly |
| Player follow-ups: add your racket → log your last restring + reminders → book your stringer | Players who ticked the box | Days 2, 5 and 11 | Tips & weekly |
| Stringer follow-ups: share your booking link (or set up your shop) → log walk-ins → your own bag | Stringers who ticked the box | Days 2, 5 and 11 | Tips & weekly |
| Weekly string check: each racket's string health, what's due; for stringers, the shop's week | People who ticked the box from 3 Dec 2026 on, **only if something is due or the shop was busy** | Thursdays from 8am New York time | Tips & weekly |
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

See every email with sample data: sign in as admin and open `/api/admin/emails/preview/player-welcome` (also `player-add-racket`, `player-reminders`, `player-stringer`, `stringer-welcome`, `stringer-share-link`, `stringer-walk-ins`, `stringer-own-bag`, `player-weekly`, `stringer-weekly`, `reminder`). `/api/admin/emails` shows how many of each have been sent or skipped.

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

## Part 2 — Turn on the hevini.com welcome codes (20 minutes)

Each member gets their own code like `10IS-K7M4QX`. All codes hang off **one** discount in Shopify, so your Discounts page stays tidy and every order can be traced to a 10IS member. 10IS adds each new code to Shopify before the welcome email goes out, so nobody is ever emailed a code that doesn't work.

**First: hevini.com is currently password-protected** (Online Store → Preferences → Password protection). Codes only help once the store is open. Until then, leave Part 2 for later: welcome emails go out without the code block, and every member's code is kept. When you finish Part 2, all the waiting codes are pushed to Shopify automatically, and the last welcome email (day 11) reminds people of their code.

### 1. Create the parent discount
Shopify admin → **Discounts** → **Create discount** → **Amount off order**:
- **Method:** Discount code. **Code:** something nobody will guess, e.g. `10IS-PARENT-X8Q4ZM`. (This first code is never sent to anyone. 10IS adds the real ones.)
- **Value:** Percentage, **15%** (or what you prefer; then set `HEVINI_DISCOUNT_PERCENT` to the same number).
- **Eligibility:** All customers. **Minimum purchase:** none (or your choice).
- **Maximum discount uses:** tick **Limit to one use per customer**. Leave **"Limit number of times this discount can be used in total" unticked**: with thousands of codes on one discount it would cap them all together.
- **Combinations:** none. **Active dates:** start today, no end date.
- **Save.** Then look at the address bar: `…/discounts/1234567890`. Copy that number.

### 2. Give 10IS permission to add codes
Shopify's current way is an app in the **Dev Dashboard**:
1. Shopify admin → **Settings** → **Apps** → **Develop apps** → **Build apps in Dev Dashboard** (or go to dev.shopify.com).
2. **Create app** → name `10IS welcome codes`.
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
| `SHOPIFY_WELCOME_DISCOUNT_ID` | the number from step 1 |
| `HEVINI_DISCOUNT_PERCENT` | `15` (must match the discount) |

/admin → Launch setup → "hevini.com welcome codes (Shopify)" turns green.

### 4. Check it
1. Sign up a test account with a real address. The welcome email has a dark **15% off** block with a code.
2. Shopify → Discounts → your 10IS discount → **Codes**: the same code is listed.
3. Tap **Shop with my code** in the email: hevini.com opens with the code already applied at checkout.

### 5. See what 10IS sells for you
- Shopify → **Analytics → Reports → "Sales by discount"**: every `10IS-…` code with its orders and revenue.
- Shopify → Analytics → sessions by UTM: `utm_source=10is`, campaigns `10is-welcome` and `10is-welcome-reminder`.
- `/api/admin/discount-codes.csv` (signed in as admin): every code with the member it belongs to and whether it's live.

Note: "one use per customer" applies to each code, so a member could pass their code to a friend, who could use it once too. Those sales still trace back to the member who shared it.

---

## Changing things later
| Want to… | Do this |
|---|---|
| Change the weekly day or time | Railway: `WEEKLY_EMAIL_DAY` (0 Sunday … 4 Thursday … 6 Saturday), `WEEKLY_EMAIL_HOUR` (0–23), `EMAIL_TIMEZONE` (e.g. `America/Los_Angeles`) |
| Change the sender's display name | Railway: `EMAIL_FROM=Hevini <contact@hevini.com>` |
| Change the wording | `server/email/templates.ts` (all copy is in that one file); preview with `npx tsx script/render-email-previews.ts` |
| Pause the welcome series and weekly email | Railway: `EMAIL_PROGRAM_PAUSED=1` (reminders and booking emails keep going). Delete it to resume. |
