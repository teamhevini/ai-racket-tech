# 10IS status log

Shared notes between every Claude session working on 10IS and Hevini, across both Claude accounts.
Read this before starting. Add an entry when you finish. Newest entry first.

**Entry format:** date (YYYY-MM-DD) · account or session name · what changed (PR or branch) · what's half-done · what's next.
Keep each entry to about 5 lines. Delete entries older than 30 days once "Now" reflects them.

## Now

- **Live on 10is.app:** everything on `main` up to PR #24.
- **Open PRs:** #26 Worldwide (branch `claude/worldwide`, worktree `.claude/worktrees/worldwide-bd0664`; 7 nullable columns, migration 0010). Reviewed Dec 6: tests pass, phone layout fine, border and postcode bugs fixed. **Not mergeable yet**: only menus are translated, no page lets you pick a country, signup's marketing box is pre-ticked (bad for UK/EU), and the predeploy check hasn't run. Needs a scope decision first (see PR description). #5 command-centre polish (idle since Dec 1). #10 Plans vs Stripe revenue check (idle since Dec 3). None of them touch the Home tabs.
- **Unpushed local work:** none known.
- **Home tabs:** player Home (`client/src/pages/Home.tsx`) and admin Home (`client/src/admin/sections/Home.tsx`) are stable, with nothing in progress on either.
- **Email:** all 10IS email sends from hello@10is.app through Resend (10is.app verified Dec 6). Inboxes on Namecheap Private Email: hello@, partners@, brayal@10is.app. Admin login stays contact@hevini.com.

## Log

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
