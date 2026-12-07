# 10IS technical overview

For a technical investor or a developer thinking of joining. Hevini Sporting, December 2026.

10IS (10is.app) is a tennis app: AI string recommendations tuned to a player's racket and history, restring reminders, a racket bag with full restring history, and finding and booking a stringer. Around it sit free tools for stringers, paid Pro and Club plans that include a hevini.com discount, and paid data products for string brands.

Shared copy: https://claude.ai/artifact/KgMY3S9ZTmgv4nCUGpfLWe. Every number below was measured from the `main` branch of `teamhevini/ai-racket-tech` on 7 December 2026, after the worldwide release (#26) was deployed.

## At a glance

| | |
| --- | --- |
| Live | 10is.app, on Railway (one web service and one managed Postgres) |
| Language | TypeScript everywhere: client, server and shared code |
| Code size | About 44,800 lines of application code (client 24,400, server 17,300, shared 3,100), plus 7,000 lines of tests |
| API | 148 JSON routes under `/api` on Express, plus robots, sitemap and security.txt |
| Data | 27 Postgres tables, defined in one Drizzle schema (`shared/schema.ts`, 987 lines), with 11 generated migrations |
| Tests | **368 tests in 44 files, all passing** (`npm test`, vitest, in-memory Postgres, no network) |
| CI | GitHub Actions runs type-check and tests on every PR. `main` is protected and needs the check to pass |
| History | 183 commits since 7 May 2026, 135 of them in Nov to Dec 2026. 26 PRs merged |
| Languages | English, Spanish, French, German (react-i18next, 11 translation files per language) |
| Catalogue | 146 rackets with specs and 67 strings seeded. Brands can add their own strings |
| Repository | **Public** on GitHub. No secrets are in it (see Security) |

## 1. Architecture

```mermaid
flowchart LR
  B["Browser<br/>React 18 + Vite SPA<br/>TanStack Query, wouter, Tailwind, i18next"]
  subgraph R["Railway"]
    S["Express server (Node 20)<br/>148 API routes · sessions · SEO HTML<br/>timers: reminders 6h, email 5m"]
    P[("Postgres<br/>27 tables<br/>+ user_sessions")]
  end
  B -- "HTTPS, JSON, session cookie" --> S
  S -- "Drizzle ORM" --> P
  S -- "recommendations, Club chat" --> O["OpenAI"]
  S -- "Checkout, Billing Portal" --> ST["Stripe"]
  ST -- "signed webhook" --> S
  S -- "stringer search" --> G["Google Places"]
  S -- "email, idempotency keys" --> RE["Resend"]
  S -- "hevini.com discount codes" --> SH["Shopify Admin API"]
```

The browser talks only to the Express server. The server owns the database and every outside call, and Stripe reports payments back through a signed webhook.

- **One deployable.** A single Node process serves the built React app, the JSON API and server-rendered SEO metadata for public pages (city stringer pages, racket and string guides). `npm run build` bundles the client with Vite and the server with esbuild into `dist/`.
- **Client.** A React single-page app (`client/src`: 121 files). Routing uses wouter (45 routes in `App.tsx`), data fetching TanStack Query, and the UI Tailwind with Radix and vaul. The admin command centre (`/admin`) is part of the same app, and its data comes only from admin-protected API routes.
- **Server.** Express (`server/`, 72 files) with route modules per domain: bag, recommend, stringers, shops and bookings, billing, brands, marketplace, account, chat, email and admin. `app.ts` sets security headers, sessions stored in Postgres (connect-pg-simple), a JSON body limit of 200 kB, and one error handler that never shows internal errors to users.
- **Shared code.** `shared/` (20 files) holds the Drizzle schema with its zod input validation, plan limits and prices (`tiers.ts`), restring-interval maths (`reminders.ts`), sponsored-placement eligibility (`sponsor-fit.ts`) and country rules. Client and server import the same files, so a price, a limit or a validation rule is written once.
- **Background work.** In production the web process also runs two timers: restring and pick-up reminders every 6 hours, and the email programme (welcome series, weekly email, member codes) every 5 minutes. An external cron can trigger reminders through `POST /api/cron/reminders`, which needs a bearer secret.
- **Local and test database.** Without `DATABASE_URL`, the server uses PGlite (Postgres compiled to WebAssembly) on disk for development or in memory for tests, built from the migrations. New developers need no database install: `npm install && npm run dev`.
- **Graceful degradation.** Each outside service is optional at runtime. With no OpenAI key, recommendations use a deterministic rule engine. Without Places or Stripe, those features say they aren't configured instead of failing. Without Resend, emails are logged instead of sent.

## 2. Data model highlights

The 27 tables fall into five groups:

| Group | Tables | Notes |
| --- | --- | --- |
| Players | `users`, `saved_rackets`, `string_jobs`, `saved_stringers`, `recommendation_runs`, `feedback`, `conversations`, `messages`, `password_resets` | `string_jobs` is the restring history: strings, tension, price, rating and the player's "how did it feel" check-in, which feeds the next recommendation. Each `recommendation_runs` row stores inputs and output as JSON for audit. |
| Catalogue | `rackets`, `strings` | Racket specs (head size, pattern, RA stiffness, weight, balance, beam, tension range) drive the engine. Seeding upserts by brand and model, so ids that history points at never change. |
| Marketplace | `shops`, `bookings`, `stringer_invites` | `bookings` has a status enum (requested, accepted, in_progress, ready, collected, cancelled, declined) plus a JSON status log. Walk-in jobs carry a claim code (unique index) that moves the job into the player's bag. |
| Brands | `brands`, `campaigns`, `campaign_events`, `retail_offers`, `affiliate_clicks`, `sample_programs`, `sample_program_shops`, `string_signals` | `string_signals` is the analytics feed for brand Insights. Players are stored only as a keyed HMAC hash, and reports never show a group under 5 players. |
| Operations | `email_sends`, `email_events`, `discount_codes`, `activity_events`, `plan_events` | `email_sends` is the send ledger with a unique dedupe key. `plan_events` logs every plan change for revenue reporting. |

Two design choices to note:

- **Additive schema only.** Production applies the schema with `drizzle-kit push --force` on each deploy (see Risks). So the schema is only ever extended. For example, worldwide added 7 nullable columns, and a missing country means "US".
- **Entitlements are computed, not stored.** `entitlementsFor(tier, isAdmin)` in `shared/tiers.ts` derives what a plan allows. Free accounts get 3 rackets, the latest 3 history entries per racket and the nearest 3 stringers. Paid plans remove the limits and the sponsored slot. Club adds the AI chat.

## 3. The recommendation engine

**Path:** `POST /api/recommend` (`server/routes/recommend.ts`) leads to `generateRecommendation()` (`server/recommend-engine.ts`, 368 lines).

1. **Inputs.** A validated questionnaire covers level, playstyle, goals, swing speed, injury, hours per week, years playing, spin, preferred feel and type, and string history. Then come the racket's catalogue specs and, for a racket in the player's bag, **their last restring and how it felt**.
2. **Prompt.** `buildPrompt()` encodes a technician's rules in priority order. Arm safety comes first: injury or RA ≥ 67 means no full stiff poly and the lower half of the tension range. Then frame stiffness, string pattern, head size and weight, beam, balance, playstyle, experience, feel and last-setup feedback. The racket's tension range is a hard bound. The model must return a fixed JSON shape: main setup, alternatives each with a reason, explanation, warnings, and the 3 to 6 factors that moved the pick.
3. **Model call.** OpenAI chat completions in JSON mode (`gpt-4o` by default, configurable). The response is parsed with a zod schema. Up to 2 attempts are made.
4. **Fallback.** If the key is missing, both attempts fail or the output doesn't match the schema, `fallbackRecommendation()` runs. It is a deterministic rule engine with the same priorities: arm-safe families and −2 lbs for injury or RA ≥ 68, no full poly for players under 5 years unless they already use it, the last set's feel adjusting tension by ±2 lbs, and tension clamped to the racket's range. It returns the same structure with its own factors, and the response carries `fallback: true`, so the UI says so plainly.
5. **Storage.** Each run is stored with inputs, output and a confidence level (high, medium or estimated, depending on how much is known). Anonymous runs are kept in the session and claimed on sign-up.
6. **Cost control.** Fixed-window rate limits allow 8 runs an hour per IP when signed out and 40 per member. The Club chat is limited to 60 messages an hour.

### The integrity rule: the AI's pick is never for sale

10IS sells sponsored placements and data to string brands, and its owner, Hevini, sells tennis gear. The product only works if players trust the pick, so the separation is enforced in code and covered by tests that block merging:

- **Order of operations.** The pick is generated and stored before any commercial code runs. `shared/sponsor-fit.ts` receives a deep-frozen copy and returns a separate placement object. It can't replace, reorder or edit the pick. The analytics write also happens after storage and only reads the output.
- **Fit before money.** A sponsored string is eligible only if it passes the same safety rules (no stiff poly for injured arms or stiff frames, unknown stiffness means not shown), belongs to a string type the technician recommended, and scores at least 70 on fit. The bid only breaks ties among strings that already fit. Brands can narrow targeting by level but never widen it.
- **No buying the pick.** The technician's own pick is never sold back as a sponsored slot. Only verified brands are served, and budgets stop serving when spent. Clicks bill once, and only for a placement that was actually shown.
- **Paid players see no sponsored placements.**
- **Hevini gets no special treatment.** Hevini can't buy the sponsored slot, its retail offer is listed in plain price order and labelled "our own shop", and the pick never mentions Hevini or the member perk.
- **Stringers can't buy rank.** Stringer search merges 10IS shops and Google Places results and sorts by distance only, in every country (`server/nearby.ts`).

Tests: `tests/sponsor-integrity.test.ts` (13 tests), `tests/hevini-integrity.test.ts` (4), and the distance-only ranking test in `tests/worldwide.test.ts`.

One limit, stated openly in `docs/b2b-plan.md`: Hevini rackets are listed first in the catalogue's "Featured" sort. That's a browsing order, not a recommendation, but a careful reviewer will notice it.

## 4. Scale and cost today

- **Deployment.** One Railway service running one Node process, and one managed Postgres. Railway builds with Nixpacks (Node 20), runs `npm run db:push && npm start`, health-checks `/api/health` and restarts on failure (up to 3 retries).
- **Running cost.** The launch guide (`docs/launch-guide.md`) estimates early monthly costs at Railway $5–20, OpenAI $5–30, Google Maps $0 (inside the free credit), Resend $0 (free tier up to 3,000 emails) and a domain at about $15 a year. Stripe charges per payment (2.9% + 30¢). These are estimates from launch week, not invoices: check the Railway, OpenAI and Google dashboards before quoting them.
- **Usage.** Live user, booking and revenue numbers aren't in the code. They're in the admin command centre (`/admin` → Investors) and should be quoted from there on the day.
- **Headroom.** The design is fine for thousands of users on one instance. Moving to several instances would need two changes. First, the rate limiter is in memory per process, so it would need a shared store. Second, the timers run inside the web process, so they belong in one worker. Sessions already live in Postgres, and the email ledger already makes double sends impossible across processes. Postgres load is light: every request is a handful of indexed queries.
- **Variable cost drivers.** OpenAI is roughly one call per recommendation and per chat message, both rate-limited. Google Places is called on stringer searches. Stripe and Resend are per payment and per email.

## 5. Security and privacy

- **Stripe webhook.** `/api/webhooks/stripe` verifies every event with `stripe.webhooks.constructEvent()` against the raw request body and `STRIPE_WEBHOOK_SECRET`. Unsigned or forged events get a 400 and change nothing. With no secret configured, the endpoint refuses with a 503. Handlers are idempotent: Stripe retries, and the success-page check and the webhook can both apply the same checkout, so a repeated event leaves the same state and logs no duplicate plan change. Card data never reaches 10IS, because checkout is hosted by Stripe. Test keys (`sk_test_…`) are used everywhere except production. `tests/billing-safety.test.ts` covers this.
- **Marketing consent.** Marketing email (the welcome series and weekly email) needs the `email_marketing` opt-in, which is **re-checked immediately before each send**. The weekly email also needs consent given under its current wording (from 3 December 2026). The sign-up box starts unticked in the UK, EU, EEA and Switzerland (GDPR and PECR) and ticked in the US. Marketing pauses itself if `COMPANY_POSTAL_ADDRESS` is missing (CAN-SPAM). Every email has RFC 8058 one-click unsubscribe. Service emails (reminders, bookings, password reset, member code) are never blocked by a marketing opt-out.
- **Email safety.** Without `RESEND_API_KEY` the system only logs what it would send, so development and tests can't email anyone. Each send first claims a unique dedupe key in `email_sends`, and the same key goes to Resend as its idempotency key. That prevents double sends across timers, cron calls, multiple servers and crashes mid-send. Marketing is capped at one email per person per day. Admin test sends go only to the admin who pressed the button.
- **Admin access.** Every `/api/admin` route sits behind `requireAdmin`, checked on the server per request against the database flag, never trusted from the client. The bootstrap admin comes from `ADMIN_EMAIL`. `tests/admin-security.test.ts` checks every section's endpoints: signed-out users get 401, players, stringers and brands get 403, forged admin flags in the body or query are ignored, revocation takes effect immediately, and responses are uncached and carry no password hashes or payment details.
- **Accounts.** Passwords are hashed with bcrypt (cost 12). The session id is regenerated at sign-in. Cookies are `httpOnly`, `secure` in production and `sameSite=lax`. Sign-in, password reset and AI endpoints are rate-limited. Password-reset requests are limited per IP and per email address.
- **Headers.** Content-Security-Policy, HSTS (2 years), `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a permissions policy. `security.txt` is published. `X-Powered-By` is disabled.
- **Secrets.** All keys come from environment variables set in Railway. `.env` is in `.gitignore`, and `.env.example` lists names only. A search of the repository finds no live Stripe keys, webhook secrets or Resend keys. The production server refuses to start without `SESSION_SECRET`. The repository is public, so this matters. The only credential-like value in the code is a demo password for seeded demo accounts, which are created only in previews and tests, never in production by default.
- **Privacy by design.** Stringer search sends Google business queries and postcodes, never a person's coordinates unless they tap "use my location" for that search. Place lookup is offline first (US ZIP list, GeoNames towns), and only the town is stored. Brand analytics use keyed-hash player ids and never show a group under 5 players. Google Analytics waits for consent in European time zones (Consent Mode v2). Umami is cookieless.

## 6. Testing and CI

- **368 tests in 44 files, all passing** on 7 December 2026. A full run took about 70 seconds on a loaded laptop; `CLAUDE.md` quotes about 30 seconds on an idle one. On a first run, with the machine heavily loaded by other jobs, 4 tests hit the 30-second per-test timeout. They passed on rerun and in a clean full run. This is worth knowing about, though it isn't a code defect.
- **Style.** Most tests are API-level: supertest drives the real Express app against an in-memory PGlite database built from the same migrations, with no network. Outside services are stubbed. Pure logic is unit-tested: reminder intervals, sponsor fit, frame profiles, translations and the predeploy diff.
- **What's covered:** auth and sessions, bag and history, recommendations and the fallback, sponsor and Hevini integrity, billing safety, the member perk, emails (consent, dedupe, locale, unsubscribe), bookings, shops and claims, stringer finder and worldwide rules, admin security and every command-centre section, SEO pages and the predeploy check.
- **CI.** `.github/workflows/ci.yml` runs `npm ci`, `npm run check` (TypeScript across client, server and shared) and `npm test` on every pull request and on pushes to `main`. Branch protection on `main` requires the `check-and-test` status.
- **Gaps.** There are no browser end-to-end tests: the React UI is checked by hand at phone width before merging, as `CLAUDE.md` requires. There's no load testing.

## 7. Internationalisation

Worldwide support (#26) was merged and deployed on 6 December 2026.

- **Languages.** English, Spanish, French and German via react-i18next. There is one JSON file per page area (11 per language), and non-English languages load on demand. `tests/translations.test.ts` fails the build if any language misses a key or a placeholder. Emails go out in the recipient's language. Legal pages, admin and server-rendered SEO text stay in English on purpose.
- **Countries.** Every country can sign up. The country is guessed from the browser's time zone and is only stored when the user confirms it. A missing country means US everywhere, so existing accounts and shops behave exactly as before.
- **Places and units.** US ZIP lookups as before. Elsewhere, GeoNames towns offline, or Google Places for postcodes when configured. Kilometres outside the US and UK. Tension shows kg next to lbs where kg is used. URLs stay `/stringers/or/portland` in the US, and elsewhere they put the country first (`/gb/stringers/liverpool`).
- **Money.** Shops price in their own currency. Catalogue string prices in dollars are only added for shops pricing in dollars, so currencies never mix in one total. Player plans stay in USD, and Stripe Checkout opens in the player's language. Stripe Tax is behind `STRIPE_AUTOMATIC_TAX=1`, off until UK VAT and EU OSS registration are done.
- **Schema impact.** 7 nullable columns, nothing renamed or removed. The predeploy check against production confirmed nothing would be dropped before it went live.
- **Not done yet:** native-speaker review of the translations, a lawyer's review of the UK/EU privacy and refund text, tax registrations, and possibly GDPR Article 27 representatives. These are listed in `docs/worldwide.md`.

## 8. Technical risks and debt, stated honestly

| Risk | Why it matters | What guards it today | What would fix it properly |
| --- | --- | --- | --- |
| **Schema push can drop data on deploy** | Production runs `drizzle-kit push --force` at every start. Any table or column missing from `shared/schema.ts` is dropped with its data, without asking. It has bitten twice: the session table was dropped on each deploy, logging everyone out (fixed 23 Nov, `f4016d7`), and a UNIQUE column stalled a deploy by asking to truncate bookings (fixed 3 Dec, `d11ae4a`). | Additive-only rules in `CLAUDE.md`. `user_sessions` is excluded in `drizzle.config.ts`. A read-only predeploy check (`npm run predeploy:check`) lists what a deploy would add and drop, and has its own tests. A local schema-review agent. Railway backups. | The check and the backup are **manual steps** today. Move to versioned migrations (`drizzle-kit migrate`) in production, or at least make the deploy run the predeploy check and stop if anything would be dropped. Take a backup automatically before each schema deploy. |
| **Bus factor of one** | The company has one founder, who isn't a professional developer. Nobody else has deep knowledge of the system. | Unusually thorough written context: `CLAUDE.md` with the rules, `docs/status.md` (a log every session must read and update), plain-English guides in `docs/`, 368 tests and protected `main`. The stack is mainstream and the repository is a single TypeScript app any full-stack developer can run in two commands. | A part-time senior developer or technical advisor who reviews merges touching schema, billing and email. Shared admin access to Railway, Stripe, GitHub and DNS held by a second trusted person. |
| **Reliance on AI-written code** | About 52,000 lines written mostly by Claude sessions, much of it in a few weeks (135 of 183 commits are from Nov to Dec 2026). Risks are uneven quality, patterns that drift between sessions, and documentation that falls out of date. It already has: the README's plan table still shows the old prices, and the predeploy command in `CLAUDE.md` is out of date according to the status log. | Tests written alongside each feature, a type-check and tests required on every PR, multiple review passes, and a shared status log. Integrity, billing and email rules are tested, not just documented. | An outside code review of billing, auth and email before raising money. Browser end-to-end tests for sign-up, checkout and booking. A rule that documentation edits ride with the code change. |
| **No error monitoring** | Errors go to the Railway log only. Nobody is alerted when a timer job or a webhook fails. | Logs, an admin "Setup" panel that shows which integrations are configured, and a reconciliation view in admin. | Add an error tracker and uptime alerts. Both are cheap and quick. |
| **Single process does everything** | Web requests, reminder and email timers, and in-memory rate limits share one process. | Fine at current scale. The email ledger is already safe across several processes. | A separate worker for the timers and a shared rate-limit store before adding instances. |
| **Third-party dependence** | OpenAI, Google Places, Stripe, Resend, Shopify and Railway. | Each one is optional at runtime. The rule-based fallback keeps recommendations working without OpenAI. | Review costs and limits as usage grows. Pin the model version for reproducible picks. |
| **Public repository** | Competitors can read the code and the business plans in `docs/`. | No secrets in the repository. Security doesn't depend on hidden code. | Decide on purpose whether it should be public. Making it private is a one-click change. |
| **Analytics hash tied to the session secret** | Player hashes in `string_signals` use `SESSION_SECRET` as the key, so rotating that secret breaks retention continuity in brand reports. | Nothing yet. | Give the hash its own key. |
| **Legal and compliance text written by AI** | Privacy, terms and the UK/EU refund promise haven't had a lawyer's review. UK VAT and EU OSS registration aren't done. | Stripe Tax stays switched off. Paid plans are still in USD. | A lawyer's review and tax registration before marketing paid plans abroad. |

## 9. Roadmap

**Already planned in the repository's docs**

- *Worldwide follow-ups* (`docs/worldwide.md`): Stripe Adaptive Pricing, UK VAT and EU OSS registration before turning on Stripe Tax, legal review including GDPR Article 27 representatives, and native-speaker review of the translations.
- *Open pull requests:* #10 reconciles plan data against what Stripe actually bills, so admin revenue shows only real billing. #5 is command-centre polish.
- *Business-side build order* (`docs/b2b-plan.md`): stringers first (free tools, walk-in claim codes, invitations from players), then brand sample programmes, then Insights subscriptions once volume supports anonymous reporting. Sponsored placements and affiliate links stay small on purpose. Next items listed there include automatic refund handling for the perk and per-user and per-IP click caps.
- *Email:* move DMARC from `p=none` to `p=quarantine` once the reports are clean.

**Engineering hardening we'd recommend next** (our view, not yet scheduled)

1. Make schema deploys safe by default: versioned migrations, or the predeploy check blocking the deploy, plus an automatic backup.
2. Error tracking and uptime alerts.
3. Browser end-to-end tests for the money and trust paths: sign-up, recommendation, checkout, booking.
4. A separate worker for timers before scaling to more than one instance.
5. An outside review of billing, auth and email code.

## 10. Talking points for a call

- "10IS is one TypeScript codebase, about 45,000 lines, React on the front and Express and Postgres on the back, hosted on Railway. A developer can run it locally in two commands with no database to install."
- "The AI pick is never for sale. It's generated and stored before any commercial code runs, sponsors only get a separate slot that must pass the same safety and fit rules, and tests that block merging enforce it, including that Hevini, our parent, can't buy it either."
- "If the AI is down, a deterministic rule engine with the same priorities takes over, and the app tells the player."
- "368 automated tests run on every change, and `main` can't be merged without them passing."
- "Payments are Stripe-hosted with signed, idempotent webhooks. We never touch card data."
- "We're careful with email: consent re-checked at send time, GDPR-style unticked boxes in Europe, and a ledger that makes double sends impossible."
- "Live in four languages since 6 December, with a schema change that was additive only."
- "The honest risks: deploys apply the schema directly, so we rely on a manual pre-deploy check; I'm a solo, non-technical founder; and most of the code was written with Claude, which is why we lean so hard on tests and written rules."

### Likely questions, with ready answers

**Who wrote the code, and can someone else maintain it?**
"Almost all of it was written by Claude, Anthropic's AI, working in sessions I direct and review. Every change goes through a pull request, a type-check and 368 tests. The repository has a `CLAUDE.md` with the rules, a shared status log and plain-English guides, so a new developer or a new AI session starts with full context. It's a mainstream stack with nothing exotic in it."

**What happens if OpenAI goes down or gets expensive?**
"A rule-based engine with the same safety priorities takes over automatically, and the app says so. Calls are rate-limited per person, and the model is a setting, so we can switch to a cheaper one."

**How do you stop brands from buying the recommendation?**
"The pick is saved before any sponsor code runs, and that code only gets a frozen copy. A sponsored string has to pass the same safety rules and a fit score of 70. Money only breaks ties between strings that already fit. Paid users see no ads. Each rule has a test that blocks merging."

**Hevini owns 10IS. Isn't that a conflict?**
"It's the main risk to trust, so it's in code. Hevini can't buy the sponsored slot, its shop is listed in price order and labelled as ours, and the pick never mentions Hevini. One honest limit: Hevini rackets sort first in the catalogue's 'Featured' browse view. That's browsing, not recommending."

**How do you avoid losing data on deploys?**
"Schema changes are additive only, and before any schema change goes live we run a read-only check against production that lists anything a deploy would drop. It has to be empty. The next improvement is making that check, plus a backup, an automatic step of every deploy."

**What does it cost to run?**
"Early estimates were about $10–50 a month all in: Railway for the app and database, OpenAI usage, and Google Maps and Resend within their free tiers. Stripe takes its usual per-payment fee." *(Check the dashboards for real numbers before the call.)*

**How many users, bookings or paying members?**
"I'll share the live numbers from our admin dashboard." *(Pull them from `/admin` → Investors on the day. They aren't in the code.)*

**Can it scale?**
"Comfortably on one instance for now. To run several, we'd move the timers to a worker and the rate limiter to a shared store. The email system is already safe across multiple servers, and sessions are already in Postgres."

**Is user data safe?**
"Passwords are bcrypt-hashed, sessions are secure cookies, admin is checked on the server for every request, and there are strict security headers. We store a player's town, not their location. Brand analytics are pseudonymised and never show a group under five."

**Why is the repository public?**
"There are no secrets in it, and security doesn't rely on hidden code. Whether it stays public is a business choice we can change any time." *(Decide this before the call.)*
