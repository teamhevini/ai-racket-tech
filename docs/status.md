# 10IS status log

Shared notes between every Claude session working on 10IS and Hevini, across both Claude accounts.
Read this before starting. Add an entry when you finish. Newest entry first.

**Entry format:** date (YYYY-MM-DD) · account or session name · what changed (PR or branch) · what's half-done · what's next.
Keep each entry to about 5 lines. Delete entries older than 30 days once "Now" reflects them.

## Now

- **Live on 10is.app:** everything on `main` up to #5, #10 and #50 (Dec 30). #26 (worldwide) went out Dec 6 at 23:41 ET. The 7 new columns are in production. The Liverpool shop (The Stringing Room) is set to GB/GBP and shows on `/gb/stringers/liverpool` in pounds.
- **Racket catalog (#54):** live since Dec 31 with 258 rackets, 113 of them new. 14 older rows are corrected (#56, live). 42 more are corrected (#57, live), 17 of which change the string advice: `docs/design/racket-catalog/stiffness.html`. List: `docs/design/racket-catalog/index.html`. 26 more 2026 rackets (4 Prince ones on shop numbers) are live since Jan 1 (#59), 284 in total. One fix waits for the founder in the `claude/tour-pro-2022-fix` PR.
- **Open PRs (Dec 31):** 3D racket colors (#55) and racket corrections (#56) are live. #53 is merged to `main`. #30 docs "Learn the 10IS code" (idle). #1 a Railway-made PR (left alone).
- **Visitors in Admin (#58):** merged Jan 1 on the founder's yes. Counting starts that day, so there is no history before it. Look at it before the ad decision on Jan 11. Never deploy code without its three tables afterwards: `push --force` would drop them and the history.
- **Revenue now matches Stripe:** the founder ran Admin → Setup → Plans vs Stripe on Dec 30 and says the numbers match. The old "3 paying, $38.97 a month" was three v1 accounts counted at today's list price; don't use it.
- **Founder to-do for worldwide:** `docs/worldwide.md` → "Founder to-do" (Stripe Adaptive Pricing, UK VAT / EU OSS before `STRIPE_AUTOMATIC_TAX=1`, legal review incl. the 14-day refund promise, GDPR Art. 27 representatives, native-speaker check).
- **New look #36:** merged and live since Dec 15. Court booking is a preview only; real booking is not to be built until the founder says so.
- **Minimal redesign + new front page (#38, with the blank-links fix #39 inside):** the founder approved the screens and said to put it live on Dec 16. Merged that day; colors are Hevini red. The approved pictures are in `docs/design/redesign/index.html` (they show the old square top bar).
- **Real 3D Solution 1 (#41):** approved by the founder and put live Dec 17. Sits at the top of the front page, above the "Find my strings" button, and replaces the drawn Solution 1 everywhere. Pictures and a short film are in `docs/design/solution-one-3d/` (they show the old logo; the model has had the current one since Dec 22).
- **Reminder emails (#45):** live since Dec 28. Found because 0 of 58 accounts were activated. Paid ads wait for this.
- **Email redesign (#46):** live since Dec 28. Before-and-after page: `docs/design/emails/index.html`.
- **"Your reminders are off" email (#47):** live, and sent by the founder to 18 players on Dec 28. Check Admin → Email on Jan 11: 5 or more with reminders on means run the $140 ad test, 2 to 4 means ask players why first, 0 or 1 means hold the ads.
- **Agents:** live (#48, #49). The Alarm is on since Dec 28 and the Watchman since Dec 29. The Analyst is on too, Mondays 7:45am, first regular report Jan 4. How they work and how to turn them on: `docs/agents.md`.
- **Racket compare:** merged to `main` as #33. Evidence JSON lives outside the repo; rebuild with `script/build-racket-evidence.ts`.
- **Pricing plan** and the switched-off Stripe test model (`claude/pricing-model-14552f`) are on hold. Its 7 review fixes went live in #50.
- **Home tabs:** player Home is rewritten in the new-look PR (`client/src/features/home/`). Admin Home is unchanged.
- **Email:** all 10IS email sends from hello@10is.app through Resend (10is.app verified Dec 6). The Railway `RESEND_API_KEY` must be allowed to send from 10is.app: the old key wasn't, and every email failed Dec 6 to 12. Check the key's domain before changing a sender address. Inboxes on Namecheap Private Email: hello@, partners@, brayal@10is.app. Admin login stays contact@hevini.com.

## Log

### 2027-01-01 · ProKennex Ki Q+ Tour Pro 2022 back to 315 g (branch `claude/tour-pro-2022-fix`, PR open)
- #57 set this row to 18x20 and 305 g, but those are the 2026 version's numbers. It goes back to 16x19 and 315 g, which shops list for the version before it.
- No page found names a 2022 model. Europe also sold a 325 g, 18x20 version. Our "Tour Pro 315" row is now almost the same racket; left alone because rows are never removed.

### 2027-01-01 · 26 more 2026 rackets (#59, merged Jan 1)
- Catalog goes from 258 to 284: Head 8, Yonex 6, ProKennex 4, Prince 4, Solinco 3, Mizuno 1 (new brand). Row data and 3D colors only, no schema change.
- The 4 Prince Tours use a shop page as the source, because Prince publishes no specs. The test allows only those four, and the racket page labels the link as a shop's.
- Left out: VCORE 100 8th Gen (weight not seen), Acrostrike 290 (Mizuno contradicts itself). Full list: `docs/design/racket-catalog/index.html`.
- Next: Head Radical 2027 after its launch (a reviewer says Jan 14).

### 2026-12-31 · Admin → Visitors (#58, merged Jan 1)
- New section: visitors, visits, pages, time, sources, `utm_` links, country, device, and the path from visit to paid. 10IS counts visits itself, without cookies or stored IPs; Umami stays on as a cross-check. Definitions: `docs/command-centre.md`. The privacy page says so too.
- Schema, additions only: `site_visits`, `site_page_views`, `visit_salts`, `users.signup_visit` (migration 0013). schema-guard: safe. Predeploy check run on Jan 1 with the founder's OK: adds these three tables and one column, deletes nothing.
- Checked with real visits in a local copy, 25 new tests and the numbers check. Not checked: a real iPhone, the Instagram app's browser, Railway's real IP header, and a real Stripe payment in the path.
- Next: open 10is.app on a phone that never logged in as admin, see it in Visitors, and compare the first days with Umami.

### 2026-12-31 · Stiffness of the older rackets corrected (#57, live)
- 46 older rackets checked through web search: 33 differ, 13 are right, 65 are unchecked. 10 cross up to RA 68 or more (players miss the arm-safe advice) and 7 drop below it. Page: `docs/design/racket-catalog/stiffness.html`.
- All 33 are corrected in `server/seed-data.ts`, plus weight, pattern or head size on 12 of the 14 doubtful rows. V-Cell 8 2022 and TF-X1 305 2022 have no proof and are unchanged.
- Tennis Warehouse's terms ban bulk collection, so don't scrape its site or its university tables.
- Next: 65 older rackets still have no checked stiffness.

### 2026-12-31 · 14 older rackets corrected (#56, live)
- Head size, pattern, weight, balance and beam in `server/seed-data.ts` now match the maker. Biggest: Boom Pro 2024, Prestige Tour 2023, Percept 97H, Pure Strike 97 v4. Ids and names are unchanged, so saved rackets keep working.
- Four Head stiffness values and two beams now match Tennis Warehouse (Prestige Pro 63 to 58, Boom MP 2026 66 to 61).
- What it changes: the specs the AI gets, and the play scores. The backup rule picker gave the same setup for 72 player types, because it ignores head size, pattern and weight.
- Not checked: an AI-written setup (no key locally) and the stiffness of the other older rows, which may also be high. Next: the 14 rows with weaker proof.

### 2026-12-31 · True colors for 49 new 3D rackets (#55, live)
- The Blade v10, Clash v3, Ultra v5, Burn v6, TF40 v3 and others were drawn in an older version's paint, and 20 more used brand colors. `shared/frame-profiles.ts` now has 21 new or corrected looks. Pictures: `docs/design/racket-colors/index.html`.
- 41 rackets were matched by eye to the maker's picture. For 8 (Radical 2025, Boost Drive, Evo Drive, Astrel, V1 Classic, Axis) only the color names are sourced; the placement is a guess.
- Colors only: no spec, advice or schema change. Not checked: the other 64 new rackets' colors, and 59 beams we have no number for.

### 2026-12-31 · Rackets 10IS was missing (#54, live)
- 113 rackets added to `server/seed-data.ts` with `sourceUrl` and `year`; 20 have a 105 sq in head or bigger. Head, pattern and weight are the maker's. Stiffness is Tennis Warehouse's scale only, so 55 rows leave it blank. 43 were read through web search because the maker bans or blocks automatic reading.
- A blank stiffness used to reach the AI and the compare page as "RA 65 (listed)". It now says unknown (`specs.ra.known`). Comfort scores for those rackets still lean on a middle value.
- Not changed: 14 existing rows that disagree with the maker and 14 that probably do (Pure Strike 97 v4, Boom Pro 2024, Prestige Tour 2023, Percept 97H). They wait for the founder's choice.
- No schema change. Not checked: an AI-written result (no key locally), most older rows, 3D colors of new versions.
- Merged on the founder's yes on Dec 31; the live search finds the new rackets. Next: which corrections to apply, then the rackets held back for a missing year.

### 2026-12-30 · From first visit to first reminder (#52 and #51 live, #53 not merged)
- Walked the phone flow as five kinds of player and found 13 problems. Ranked list and before-and-after pictures: `docs/design/first-reminder/index.html`. All were seen on screen; the ranking is a guess.
- Biggest: the save-a-racket form hid the reminder, players who don't know their racket were never asked to save one, and "Not sure" meant no reminder ever. All in #52.
- No schema change. Reminder defaults are unchanged (off for UK, EU, Swiss accounts). #53 puts the "emails are off" card on Home, so it also reaches the 18 players counted on Jan 11.
- Not checked: a real iPhone or Instagram browser, an AI-written result, a delivered reminder. de/es/fr lines need a native check. Seen, not fixed: dates and part of Account → Notifications are still English in other languages.
- #52 and #51 merged on the founder's yes on Dec 30. Both deploys succeeded and the live questions work at phone size. Next: #53.

### 2026-12-30 · Billing, booking and unsubscribe fixes, package updates (#50, #10, #5, live)
- The 7 fixes from Dec 11 (4273b62) were never pushed and all 7 bugs were still live. Now on current `main`, with tests.
- A second review found more, also fixed: Lifetime Pro and a subscription no longer cancel each other out, a failed Stripe cancellation is retried, a failed "Ready" can be tapped again, and the unsubscribe link alone can no longer turn mail on (only the page that just turned it off can, for an hour).
- New column `recommendation_runs.fallback` (default false): the "our AI technician was busy" notice now shows. Packages updated, incl. drizzle-orm 0.39 to 0.45. Left: zod 4 (3 type errors, may change error texts) and vitest (tests only).
- #10 and #5 merged with `main`. In #10 a Stripe timeout no longer counts as "not billing". Old notes in #34, #35 and #37 are covered here.
- The founder said to merge all three on Dec 30. Each deploy succeeded and the public pages answer. The founder then fixed the revenue log and says it matches Stripe. Not tried: a real Stripe checkout.

### 2026-12-29 · Watchman and Analyst switched on (branch `claude/watchman-on`)
- The founder set the token on Railway, GitHub and the "10is Agents" cloud environment. The fire drill email arrived.
- First cloud run: "refused the token". Node's fetch skips the cloud proxy that adds the token, so the prompt now runs the script with `NODE_USE_ENV_PROXY=1`. Second run: All good.
- Both send one phone notification per report, good news included. The Watchman's reached the founder's phone. They only reach a phone signed in to the Claude account that owns the tasks.
- GitHub started only 2 of the Alarm's scheduled runs in its first 22 hours, so treat it as a check about twice a day.

### 2026-12-28 · Agents that watch 10IS: Watchman, Analyst, Alarm (branch `claude/agents-watchman`)
- `GET /api/ops/status` (needs `OPS_READ_TOKEN`; 404 until it's set): times and counts only. `agents/watchman.mjs` judges it every morning, `agents/analyst.mjs` every Monday, and a GitHub workflow runs the Watchman every 3 hours and fails when something is broken.
- `OPS_EMAIL_CHECK=1` emails ADMIN_EMAIL once on days when no other email went out, so a quiet day can't hide an outage like Dec 6–12. Off by default.
- Tried on a local copy: every email failing, email timer stopped, wrong token, site down. Each was caught. Not tried: a real cloud run, and whether GitHub's alert reaches the founder's phone (fire drill in `docs/agents.md`).
- No schema change. The Ads Assistant is a plan only (`docs/ads-assistant-plan.md`).
- Next: the founder's OK to merge, then the setup steps in `docs/agents.md`.

### 2026-12-28 · One-off email to players whose reminders are off (branch `claude/reminders-on-email`)
- `server/email/reminders-on.ts`: asks opted-in players with a racket saved before #45, no restring logged and reminders off when they last restrung it. One button to the bag. Four languages; de/es/fr need a native check.
- Nothing sends it on a schedule. Admin → Email shows the number and needs two presses; the server refuses if the number has changed. Dry run without a sender, one per player (ledger key `reminders-on/<user id>`), opt-in checked again before each send, one marketing email a day.
- Also fixed: the bird logo was blocked in Admin's email previews, and logging in from `/bag?…` lost the rest of the address.
- Next: founder's OK to put it live, then the founder presses send. Goal: about 12 players with reminders on within two weeks, before any ads.

### 2026-12-28 · Every email redesigned to match the site (branch `claude/email-redesign`)
- New look in `server/email/layout.ts`: white cards on gray, the phone's own font, bird logo with live text, one red button, real dark mode. No serif, lime, green or cream left.
- Password reset, booking updates and our own contact-form note now use it too, and are in the previews (24 in all, `script/render-email-previews.ts [dir] [en|es|fr|de]`).
- Words, links, prices, unsubscribe and sending rules are unchanged. Checked by script at 320, 390 and 700 px in four languages, light and dark. Not checked in real Gmail or Outlook: no test was sent.
- The founder said to put it live on Dec 28. Next: a test send to contact@hevini.com. Then draft the email to players who saved a racket.

### 2026-12-28 · Saving a racket turns reminder emails on (branch `claude/reminder-emails-on-save`)
- Why: account reminder emails are off by default, saving a racket never turned them on, and nobody was asked for a restring date, so no reminder could go out.
- "Add a racket" now asks "When did you last restring it?" (must be answered, "Not sure" counts) and has the switch "Email me when it's time to restring". The bag shows a card to players with a racket and emails off. A rough answer becomes a history entry with no strings, tension or price, noted "Rough date you gave us" (14, 60 or 91 days ago, `shared/reminders.ts`).
- Rules: nobody is switched on without tapping; an "unsubscribe from all" is never lifted here; the switch starts off for UK, EU and Swiss accounts and for anyone who turned reminder emails off. Account now records reminder on/off in `email_events`. Tapping the switch off also pauses that racket's countdown, as before.
- No schema change. One line in Privacy updated to match. New de/es/fr lines need a native check.
- The founder approved it and said to put it live on Dec 28. Next: draft one email to opted-in players with a racket (not to be sent without a yes).

### 2026-12-22 · Current logo on the 3D Solution 1 (branch `claude/solution-one-new-logo`)
- The model and its four still pictures now carry the red bird and the bold HEVINI from hevini.com, replacing the old round mark. Rebuilt from the updated Blender files; `script/solution-one/export.py` has the new color, size and position, and `stage.ts` keeps the red from turning pink.
- No change to `shared/`, `server/`, prices, emails or rankings. Check and all 416 tests pass; front page, racket page and bag looked at on phone and computer, day and night.
- Half-done: the pictures and film in `docs/design/solution-one-3d/` still show the old logo. "SOLUTION ONE" keeps its lettering, as it is the model name.
- The founder saw the screenshots and said to put it live on Dec 22. Not checked: a physical iPhone. Next: replace the old logo in the factory artwork for the Solution 1.

### 2026-12-18 · Plainer wording across the whole site (draft #43, branch `claude/unslop-site`)
- About 40 wording edits: en locale files, copy typed into pages/components, the app listing (`manifest.webmanifest`) and the emails. Em dashes, "genuinely/really/actually", slogan endings and repeated "two taps" removed. No prices, plan names, legal text, keys or placeholders touched. Before/after table: `docs/copy/unslop-review.md`.
- es/fr/de changed only where the English meaning changed; the review doc lists the reworded lines a native speaker should check. Check and all 416 tests pass; main pages and the shop console checked at 390px. Brand portal not clicked through.
- Next: the founder reviews the table, then merge. Later: the racket review summaries in `shared/racket-evidence.ts` and the AI instructions still have the patterns found in the Dec 9 check.

### 2026-12-17 · Real 3D Solution 1 and smaller downloads, approved and put live (#41, #42)
- The front page leads with the string finder: headline, the founder's Blender model of the Solution 1 to catch the eye (spin, zoom, tap the strings, two grips; labeled "Solution 1 by Hevini"), then the one red button, "Find my strings", which scrolls to the racket question. "Pre-order the Solution 1" is the quiet second button to hevini.com. The founder asked for this order: 10IS is a tool first. Every page that drew the Solution 1 uses the model or a still of it; other brands are unchanged (7 checked, pixel for pixel).
- Code: `client/src/components/solution-one/`. Rebuild the files with `script/solution-one/build.sh`, pictures with `shoot.mjs`, film with `record.mjs`. Model plus textures is about 760 KB. The live security policy blocks `blob:` and WebAssembly, so textures are separate files and the unpacker is plain JavaScript; the policy was not changed.
- No change to `shared/`, `server/`, prices, emails, or how rackets are ranked.
- Correction (Dec 17): 10is.app does NOT send its JavaScript uncompressed; an earlier version of this entry was wrong. Railway's edge already gzips pages, JS and CSS for browsers that accept gzip (a test asking only for `br` gets the full size). So #42 saves about 12% on today's scripts and styles, not 70%. Its real gain should be the 3D `.glb` files in #41 (about 780 kB to 394 kB for the racket and one grip); whether the edge gzips `.glb` is untested. #42 went live first (Dec 17, about 7:55 ET): every page answered, and scripts arrive as `br`.
- The shop has no Solution 1 page yet, so the button goes to the home page.
- Dec 17: checked with #42 (smaller downloads) merged in, in Safari on the iPhone simulator: grip switch right after loading, spin, pinch, scroll, "Find my strings", racket search, night. All fine, and every compressed file unpacks to the exact original. #41 and #42 conflict only in this file.
- Not checked: a physical iPhone, native speakers for the new de/es/fr lines. Next: a Solution 1 page in the shop for the pre-order button.

### 2026-12-16 · Smaller downloads (#42, live since Dec 17)
- The server now sends text files compressed. The build writes `.br` and `.gz` copies of JS, CSS, SVG and `.glb` files (`server/compress.ts`, called from `script/build.ts`); pages and API answers are compressed as they are sent. Pictures, fonts and the AI chat stream are left alone. New package: `compression`.
- Front page at phone width, local production build, own files only: 1,554 kB before, 426 kB after. The "before" is without Railway's own gzip, so the real saving is much smaller (see the correction above). Most of what is left is the 3D racket (119 kB) and the main script (88 kB).
- `tests/compression.test.ts` covers the built files, the chat arriving piece by piece, and the Stripe webhook signature. No schema, price or email change.
- Not checked: the full built server (`npm start`) was not started locally, only its page-serving code and the app under test.
- Live check done Dec 17: `/assets/*.js` answers with `content-encoding: br`.

### 2026-12-16 · New headline in search results and shared links
- Founder said yes. The site title (browser tab, Google, installed app name, link previews) is now "10IS: Find the right strings for your tennis racket"; "tennis" is added because the title is read without the page around it. `server/seo/pages.ts` is what Google sees, `client/index.html` is the fallback.
- New share picture in the Hevini red look (the old one was still lime green). Redraw with `script/design/share-picture.mjs`, then raise `?v=` on `og.png`, or chat apps keep showing the old one.
- #38 is live and was checked on 10is.app. Google updates its results in its own time.

### 2026-12-16 · Rounded edges, code review, go-live (#38)
- The top bar is now a rounded bar like the one at the bottom, and pages fade out behind both. The strips the phone paints around the page follow the site's day/night choice instead of the phone's (`client/src/hooks/use-theme.ts`, guarded by `tests/theme-edges.test.ts`). Anything that sticks below the top bar uses `--header` / `.edge-under` in `index.css`.
- Reviewed with the Elephant and Goldfish add-on (`egm`). Fixed: Back from Stripe could leave "Opening secure payment…" on screen forever; "Save it to my bag" did nothing on a setup someone else shared; a password reset lost the guest's setup and where they were going; the top bar was too crowded on tablets and in German and French; keyboard focus and section links hid behind the bar; a failed racket search said "No match".
- No schema, price, Stripe or email change. Server changes: `signInKeepingRuns` in `server/routes/account.ts`, also used by the password reset.
- Second round: the offline page never showed (`client/public/sw.js`), the Back button miscounted after in-page links and jumps, the page could scroll or jump behind an open menu, redirects after login are stricter (`client/src/lib/safe-next.ts`).
- Checked in Safari on the iPhone simulator, front page by day, by night, and day page on a night phone. It showed a gray strip around Safari's own bar; fixed in `.edge-bottom` (solid color with a mask, never a see-through gradient). With a menu open, Safari keeps the strip by the clock undimmed; `theme-color` does not change that.
- Not checked: a physical iPhone, a real Stripe payment, native speakers for de/es/fr.
- Known, not fixed: the "AI was busy, run it again" notice never shows (see the blank-links entry).

### 2026-12-16 · Founder approved the redesign (draft PR #38, still not merged)
- Every marked screen came back "New look" or "Keep" (both mean: use the redesign). The one written note, on the front page, asks for a simple headline that starts the string finder or buttons for each tool; the page already has both, so no code changed.
- Screen 62 (Plans, signed out) was not marked; its signed-in twin (63) was kept.
- Next, only on the founder's yes: bring #39 into this branch (keep `lnk` in `Setup.tsx`), re-run checks, merge. Merging deploys. Still untested: a real Stripe test payment and a real iPhone.

### 2026-12-16 · Front page that converts, American English (same draft PR #38)
- Front page (`Landing.tsx`): "Find the right strings for your racket", with the racket question right there (`features/RacketSearch.tsx`, shared with Setup), then a button per tool, join, Pro. `/setup` takes `?racketId=…&start=2`, `?unknown=1&start=2` and `?q=`.
- Result → "Save it to my bag" → sign up → back to the same setup with the racket filled in (`?save=1`). Pro card (`features/ProOffer.tsx`) → sign up → payment opens once (`/pricing?buy=pro`, `features/plans.ts`). Prices, Stripe and `shared/schema.ts` unchanged.
- British spelling is out of the site, guarded by `tests/american-english.test.ts` (fix with `npx tsx script/us-english.ts --fix`). Emails in `server/email/` were left alone and still have some ("labour", "straight away").
- Not done: real Stripe test payment (it was faked in the click-through), native check of new de/es/fr text, site title and share picture still use the old headline.

### 2026-12-16 · Minimal redesign session (draft PR, not merged)
- On `claude/app-redesign-minimal`: every screen restyled on top of #36 with two quiet colors and one accent, iPhone-style type and small movement. Nothing changed in `shared/`, `server/`, prices or words. Colors live in `client/src/index.css`, movement in `client/src/components/motion/`.
- Review page: `docs/design/redesign/index.html`, 108 screens day and night, live look next to the new one where #36 had redone it, three color choices (the founder picked A, Hevini red; yellow and clay are out of the code). Rebuild with `script/design/` (`shoot.mjs`, `clips.mjs`, `gallery.mjs`).
- Found, not fixed (already live): links inside some translated sentences show no text, for example "Create a free account" on Setup and "privacy policy" on How we rank.
- Next: founder marks screens, then apply the notes and drop `docs/design/redesign/live/`.

### 2026-12-16 · Blank links session (draft PR, not merged)
- On `claude/fix-translated-links`: four links inside translated sentences had no visible text in any language (Setup "Create a free account", Bag "go unlimited", recommendation "Run it again", How we rank "privacy policy"). The strings used a `<link>` tag, which HTML treats as always empty. Renamed to `<lnk>` in the 4 components and 16 strings; no wording changed.
- `tests/i18n-tags.test.ts` fails if a locale string uses a void HTML tag again. Checked: 401 tests and tsc pass; all 4 links seen at phone width in en/de/es/fr (the "AI was busy" notice was forced on for the check).
- Watch out: #38 (minimal redesign) edits the same pages. When the two meet, keep `lnk:` in the components and `<lnk>` in the strings together.
- Found, not fixed: the "AI was busy, run it again" notice never shows to real players. `POST /api/recommend` returns `fallback`, but the recommendation page reloads the run from `GET /api/recommendation-runs/:id`, which doesn't include it.

### 2026-12-15 · UI redesign session (open PR, not merged)
- On `claude/ui-redesign`: new look for Home, Bag, Setup, Stringers, Account, the front page, business page and contact page, on phone and computer, day and night. Colors and shared pieces: `client/src/index.css`, `components/ui/`, `DotRing`, `RacketDrawing`, `LiveRacket`. The 3D rackets are unchanged and only one runs at a time.
- New: `/courts` (example club, nothing can be booked, "Tell me when it opens" sign-up) and a contact form (`shared/contact-form.ts`, `server/routes/interest.ts`). Both show in admin under Engagement. The team email is a dry run in development. Migration 0011, two new tables only; schema-guard found nothing that would be dropped.
- Wording: American spelling in the app, new headline "Know when your racket needs new strings" (site title, share picture, manifest). New text is in en/de/es/fr; de/es/fr need a native-speaker check. Prices and plan limits unchanged.
- Checked: 399 tests, tsc and build pass; clicked through as a visitor, player, stringer, brand and admin.
- Next: founder runs the predeploy check, reviews and merges. Account section details, Contact info text and legal pages are still English only.

### 2026-12-09 · Racket compare session (unslop pass, same PR)
- Ran an unslop (AI-writing) check over the whole site. Full findings: shared notes folder `unslop-audit-2026-12-09.md` (tier 2 and 3 not done yet).
- Fixed the top six on `claude/racket-compare-cd7c52`: "Most popular" badge on the brand Insights plan → "Recommended" (no data behind it); racket review lines rewritten in one plain voice with duplicates merged (evidence rebuilt, sources unchanged); recommendation prompt (2–3 sentence explanations, confidenceReason = what would change the pick, warnings empty when none, style bans); chat prompt (no openers/sign-offs, say when a spec is unknown); About page rewritten from facts already on the site; shop pitch ("Two short steps", "tensions in large type") in all 4 languages.
- Also: restring email "Book it" → "them" for 2+ rackets (all 4 languages); stiffness now matches Tennis Warehouse on all 26 measured frames (a test checks it).
- Next: tier 2 items in the audit file; needs the founder's OK on wording.

### 2026-12-09 · Racket compare session (open PR, not merged)
- On `claude/racket-compare-cd7c52`: free `/rackets/compare` (2–3 frames: dot chart, "which suits you", specs side by side, how each plays, sources) plus "How it plays" on racket pages, links from the catalog and the phone menu. Scores come from player reviews (Tennis Warehouse, Tennisnerd, Reddit, Talk Tennis, YouTube transcripts) summarised in our words, cited, no reviewer names. No schema change; data in `shared/racket-evidence.ts`, engine in `shared/racket-profile.ts`. String recommendations now get the play scores too.
- Fairness: one formula for every brand, tested by swapping brands. Hevini's notes show as labelled maker notes and never feed a score. Solution 1 is "limited" (0 independent reviews), so every score is marked estimated.
- Founder follow-up, same PR: Solution 1 set to the maker's spec (97 in², 300 g / 10.6 oz, 6 pts HL, 50–60 lbs). Stiffness (RA) on 10 frames set to Tennis Warehouse's measurement. "Pure Aero 100 2023" merged into "Pure Aero 2023" on boot (`MERGED_DUPLICATES` in `server/seed-data.ts`: saved recommendations move over, then the row is deleted; catalog is now 145). Compare page shows every chosen frame in 3D (any of the catalog). The "Featured" sort keeps Hevini on top (founder's call).
- Next: founder reviews and merges the PR; refresh evidence when Solution 1 gets reviews.

### 2026-12-09 · Main session (free racket catalog)
- On `claude/free-catalog`: the founder decided the full catalog (146 frames) is free for everyone, signed in or not. Removed `fullCatalog` and `FREE_CATALOG_PER_BRAND` from `shared/tiers.ts`, the locked section on `/rackets`, and the "full racket catalog" line from Pro (pricing.json in all four languages, plus Terms). Added "The full racket catalog" to the Free plan list in all four languages. Prices unchanged.
- Checked at 375 px signed out and signed in on the free plan: 146 cards, no lock. 368/368 tests pass and tsc is clean.

### 2026-12-09 · Main session (racket menu)
- On `claude/racket-menu`: signed-in members on phones now get the ☰ menu (racket catalog, strings, tension calculator, pricing, about, contact). Before this, only signed-out visitors had it, so members had no way to reach `/rackets` on a phone. The "Open your shop" card is hidden for people who already have a shop, and the log-in buttons only show when signed out. `client/src/components/Layout.tsx` only. 368/368 tests pass and tsc is clean.
- Open question for the founder: the full catalog (146 frames) is a paid perk (`fullCatalog` in `shared/tiers.ts`). Free members and visitors see 3 per brand (36).

### 2026-12-06 · Worldwide session (merged and deployed)
- Predeploy check against production: adds the 7 columns, deletes nothing. Merged #26 and Railway deployed it (SUCCESS). Live pages checked at phone width.
- Set shop id 3 (Liverpool, UK; it had been filed as Liverpool, NY) to country GB, currency GBP, Liverpool town-centre coordinates. No other rows touched.
- How to run the predeploy check from a laptop (the app's DATABASE_URL is Railway-internal): `railway run --service Postgres --environment production sh -c 'DATABASE_URL="$DATABASE_PUBLIC_URL" npm run predeploy:check'`. CLAUDE.md still shows the old command.
- No backup taken first (no pg_dump on this Mac); the change was additive only.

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
