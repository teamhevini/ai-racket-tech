# 10IS status log

Shared notes between every Claude session working on 10IS and Hevini, across both Claude accounts.
Read this before starting. Add an entry when you finish. Newest entry first.

**Entry format:** date (YYYY-MM-DD) · account or session name · what changed (PR or branch) · what's half-done · what's next.
Keep each entry to about 5 lines. Delete entries older than 30 days once "Now" reflects them.

## Now

- **Live on 10is.app:** everything on `main` up to PR #24.
- **Open PRs:** #26 Worldwide (branch `claude/worldwide`, worktree `.claude/worktrees/worldwide-bd0664`; 7 nullable columns, migration 0010). **Ready for the founder's review**: core pages in EN/ES/FR/DE, country pickers on sign-up, stringer search, shop sign-up, Account and shop settings; marketing box unticked in UK/EU; km; prices in the shop's currency. 350/350 tests, build passes, clicked through US/UK/DE at phone width. Still to do before merge: run the predeploy check (it couldn't reach the database from a laptop), legal review, translation check. See `docs/worldwide.md`. #5 command-centre polish (idle since Dec 1). #10 Plans vs Stripe revenue check (idle since Dec 3).
- **Unpushed local work:** none known.
- **Home tabs:** player Home (`client/src/pages/Home.tsx`) and admin Home (`client/src/admin/sections/Home.tsx`) are stable, with nothing in progress on either.
- **Email:** all 10IS email sends from hello@10is.app through Resend (10is.app verified Dec 6). Inboxes on Namecheap Private Email: hello@, partners@, brayal@10is.app. Admin login stays contact@hevini.com.

## Log

### 2026-12-06 · Worldwide session (translations and emails)
- On `claude/worldwide`: shop console, city pages, shop/booking pages, plans and business FAQ translated; emails in the recipient's language (dedupe keys, dry-run and opt-in checks unchanged); ES/FR/DE reviewed for meaning and register; `tests/translations.test.ts` guards keys. Refunds: UK/EU buyers get 14 days (founder to confirm).
- Half-done: predeploy check still not run (the safety check blocked running it with the public database URL; the founder needs to run it).
- Next: founder runs the predeploy check, reviews legal text and Stripe Tax, then merge.

### 2026-12-06 · Worldwide session (finished #26)
- On `claude/worldwide`: stringer finder (country picker, km, translated, "invite your stringer" card abroad), city pages outside the US, Account country/language, shop settings country/postcode/currency, bookings priced in the shop's currency, privacy UK/EU section, terms consumer clause, local city names (München), `docs/worldwide.md` (migration plan and founder to-do list).
- Half-done: predeploy check not run (`postgres.railway.internal` isn't reachable locally; the founder needs to run it from somewhere that can reach the database, or with the public database URL). Emails, the shop console, the city FAQ and legal pages are still in English.
- Next: founder reviews the legal text and Stripe Tax registrations, then the predeploy check, then merge.

### 2026-12-06 · Tennis app email inboxes setup (review of #26)
- Reviewed PR #26 at phone width. Fixed on the branch (372428e): border cities placed in the US, and a non-US postcode alone couldn't set a home area. 349/349 tests pass.
- Next: decide worldwide v1 scope (full page translation or hide the language picker; a country picker on shop signup and stringer search), then the predeploy check.

### 2026-12-06 · Tennis app email inboxes setup (later)
- Added this status log and committed CLAUDE.md (PR #25). Pushed `claude/worldwide` and opened PR #26 for it, with the schema checked: additive only.
- Next: review #26 and test it at phone width, then run the predeploy check before merging.

### 2026-12-06 · Tennis app email inboxes setup (Claude Code, desktop)
- Set up the 3 Namecheap Private Email inboxes and DNS on 10is.app (Private Email MX/SPF/DKIM, Resend DKIM plus `send`/`rsend`, DMARC p=none with reports to hello@).
- PR #24 merged: app sender and customer contact address are now hello@10is.app. A test email to hello@ was received.
- Next: in about 2 weeks, if the DMARC reports are clean, move DMARC to `p=quarantine`.

### 2026-12-06 · earlier today (from git history)
- Merged: #20 Hevini member perk ($20 off $100+ for Pro/Club), #21 opening-day $10 welcome codes, #22 plainer copy, #23 Pro Lifetime stops after Jan 31, 2027.
