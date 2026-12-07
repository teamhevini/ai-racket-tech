# Learn the 10IS code

A guide to how 10is.app is built, written for the founder to read alone. It assumes no technical background, and every technical word is explained the first time it appears. It also has a glossary at the end.

Shared copy: https://claude.ai/artifact/CdVxuMkQrkandib5rRAEMp. Checked against the code on `main` on 7 December 2026, after the worldwide release (pull request #26) went live.

**How to read it:** sections 1 and 2 give the big picture. Section 3 is a tour of the folders. Sections 4 to 8 explain one feature each. Sections 9 to 11 cover how changes go live, how Claude works on the code and the safety rules. Then come the glossary and some exercises.

---

## 1. The big picture: what happens when a player opens 10is.app

10IS has three main parts, plus some outside services:

- **The client** is the part that runs in the player's browser on their phone or laptop: the screens, buttons and forms. It lives in `client/src`.
- **The server** is a program running on a computer in a data centre (rented from **Railway**, a hosting company). It holds the rules: who is signed in, what a free account may see, how a recommendation is made. It lives in `server/`.
- **The database** is where everything is stored for good: accounts, rackets, restring history, shops, bookings, payments. It is a **Postgres** database, also hosted on Railway.
- **Outside services** do the specialist jobs: OpenAI (the AI recommendation), Stripe (payments), Google Places (finding stringers), Resend (sending email) and Shopify (hevini.com discount codes).

Here is one visit, step by step:

1. **The browser asks for the page.** The player types 10is.app. Their browser sends a **request** (a message asking for something) over the internet to the server on Railway.
2. **The server sends the app.** It replies with a small HTML page (the skeleton of a web page) and a bundle of **JavaScript** (the programming language browsers run). For search engines it also fills in the page's title and description first (`server/seo/`), so Google can read each page.
3. **The app starts in the browser.** The JavaScript draws the screens using **React** (explained below). From then on, moving between screens doesn't reload the page. The app only redraws what changed.
4. **The app asks the server for data.** To show the player's bag, the app calls an **API** route such as `GET /api/bag`. An API (application programming interface) is a list of addresses the server answers, each returning data instead of a web page. The server checks the player's **session cookie** (a small signed ticket the browser keeps after sign-in) to know who they are.
5. **The server asks the database.** It runs a query ("give me every racket belonging to user 42") and gets rows back.
6. **The server answers in JSON.** JSON is a plain text format for data, like `{"model": "Blade 98", "tension": 52}`. The app turns it into what the player sees.
7. **Sometimes the server calls an outside service** before answering: OpenAI for a string recommendation, Google for nearby stringers, Stripe for a payment.

Two things also happen without anyone visiting. In production the server runs **background jobs** on a timer: every 6 hours it checks for restring reminders and pick-up reminders, and every 5 minutes it runs the email programme (welcome series, weekly email, member codes).

## 2. The stack, and why each piece was chosen

"Stack" means the set of tools and services an app is built from. These are the ones in `package.json` and the hosting files. The code doesn't record why each was picked, so the right-hand column gives the reasons each one suits 10IS.

| Piece | What it is, in plain terms | Why it fits 10IS |
| --- | --- | --- |
| **TypeScript** | JavaScript with labels on every piece of data ("this is a number", "this is a user"). A tool called the compiler checks the labels before the code runs. | One language for client, server and shared code. The labels catch many mistakes before a player sees them. `npm run check` runs this check. |
| **React** | A library for building screens out of reusable pieces called **components** (a racket card, a booking sheet). | The most widely used way to build web apps, so any developer or AI knows it. |
| **Vite** | The tool that serves the app while you work on it and packs it into small files for production. | Very fast. Changes show up in the browser almost instantly. |
| **Tailwind** | A way of styling (colours, spacing, fonts) by writing short class names right on each element. | Keeps the look consistent without separate style sheets. |
| **TanStack Query** | Handles fetching data from the server, caching it and refreshing it. | Saves writing the same loading and error code on every screen. |
| **Express** | A small, popular framework for writing web servers in JavaScript. | Simple, well understood, runs the same code locally and on Railway. |
| **Drizzle** | An **ORM** (object-relational mapper): you describe the database tables in TypeScript and write queries in TypeScript instead of raw **SQL** (the language databases understand). | The table definitions in `shared/schema.ts` are the single source of truth. The same file gives the client and server their data types. |
| **Postgres** | A free, reliable, widely used database. | Industry standard. Railway runs it for us. |
| **PGlite** | Postgres shrunk into a file that runs inside the app itself, with no separate database to install. | You can run 10IS on a laptop with `npm run dev` and nothing else. The tests use an in-memory copy, so they never touch real data. |
| **Stripe** | The payment company. It takes card details on its own checkout page, so card numbers never touch our server. | Handles subscriptions, one-off payments, receipts, refunds and tax. |
| **Resend** | A service that sends email for apps. | Simple, and it supports **idempotency keys** (explained in section 7), which stop double sends. |
| **Shopify** | The shop software that runs hevini.com. 10IS talks to it to create and delete discount codes. | The Hevini member perk and the welcome codes need codes that work at hevini.com checkout. |
| **OpenAI** | The AI model behind the string recommendation and the Club chat. The default model is `gpt-4o` unless `OPENAI_MODEL` says otherwise. | Writes a tailored setup with reasons. A rule-based backup takes over if it fails (section 4). |
| **Google Places** | Google's business directory. | Lists every stringer Google knows about, not only shops that joined 10IS. |
| **Railway** | The hosting company. It builds the code, runs the server and hosts the Postgres database. | One place for app and database, and it deploys automatically from GitHub. |
| **GitHub** | Where the code is stored, with its full history. Each proposed change is a **pull request** (section 9). | Every change is tested before it reaches `main`, and anyone can review it line by line. |
| **vitest** | The tool that runs the automated tests. | Fast, and it understands TypeScript directly. |
| **i18next** | Translation library: each screen looks up its words in a file for the player's language. | 10IS now works in English, Spanish, French and German. |

## 3. A guided tour of the folders

The code has about 52,000 lines of TypeScript in total. Here is where they live (counted on 7 December 2026):

| Folder | What's in it | Size |
| --- | --- | --- |
| `client/src` | Everything the player sees | 121 files, about 24,400 lines |
| `server/` | The rules, the API and the background jobs | 72 files, about 17,300 lines |
| `shared/` | Code both sides use, including the database tables | 20 files, about 3,100 lines |
| `tests/` | Automated tests | 45 files, about 7,000 lines |
| `migrations/` | The database's change history | 11 SQL files |
| `script/` | Small helper programs | 4 files |
| `docs/` | Guides and plans in plain English | |

### `client/src`: what the player sees

- `pages/` has one file per screen: `Home.tsx`, `Bag.tsx`, `Setup.tsx` (the questions before a recommendation), `RecommendationPage.tsx`, `Stringers.tsx`, `Pricing.tsx`, `Account.tsx` and so on. Sub-folders hold the shop console (`shop/`), the brand portal (`brand/`), marketplace pages (`market/`) and the business pages (`business/`).
- `features/` has bigger building blocks used on several screens: the racket form and card, the restring form, the booking sheet, the sponsored slot.
- `components/` has smaller shared pieces: the page layout, the chat bubble, the freshness ring (the circle showing how fresh the strings are) and `ui/`, the basic buttons and inputs.
- `admin/` is the command centre at `/admin` (section 8).
- `i18n/locales/` holds the translations: one folder per language (`en`, `es`, `fr`, `de`), each with 11 files such as `bag.json` and `pricing.json`.
- `hooks/` and `lib/` hold helpers: `lib/api.ts` is how the client talks to the server, `hooks/use-me.ts` fetches the signed-in player.
- `App.tsx` lists every address in the app (`/bag`, `/stringers`, `/pricing`...) and which page draws it.

### `server/`: the rules

- `index.ts` starts everything. `app.ts` assembles the server: it sets up sessions and security headers, plugs in every group of routes, and turns errors into polite messages.
- `routes/` has one file per area of the API. `bag.ts` (rackets and history), `recommend.ts`, `stringers.ts`, `shops.ts` (shops and bookings), `billing.ts` (Stripe), `brands.ts`, `marketplace.ts`, `account.ts`, `chat.ts`, `admin.ts` and others. In total the server answers **148 API addresses**.
- `recommend-engine.ts` makes the string recommendation (section 4).
- `auth.ts` handles sign-in, plan permissions (called **entitlements**), admin checks and rate limits.
- `storage.ts` collects common database reads and writes. `db.ts` connects to Postgres in production, or to PGlite locally.
- `email/` holds the email programme: templates, the send ledger, the sender. `reminder-mailer.ts` sends restring reminders.
- `admin/` computes the command-centre numbers. `seo/` writes page titles for search engines. `perk.ts` and `email/discount.ts` run the hevini.com codes.

### `shared/`: one set of rules for both sides

- `schema.ts` defines all **27 database tables** and the checks on what players may type (for example, tension must be a number in a sensible range).
- `tiers.ts` holds plan prices and limits: the 3-racket limit for free accounts, Pro at $6.99 a month or $49 a year, Club at $12.99 or $99, Pro Lifetime at $149 until 31 January 2027, and the shop and brand plans.
- `reminders.ts` holds the restring maths: polyester stays playable about 20 hours, softer strings about 40, and the reminder interval follows from hours played per week.
- `sponsor-fit.ts` holds the rules that keep sponsored placements honest (section 4).
- `countries.ts` and `locales.ts` hold the worldwide settings.

Because the client and server both use these files, a price or limit is written once and can't disagree between the pricing page and what the server enforces.

### `migrations/`: the database's change history

Each SQL file (`0000_init.sql` up to `0010_worldwide.sql`) records one change to the tables. These files are made automatically by `npm run db:generate` from `shared/schema.ts`. They're used to build your local PGlite database and the test database. Production works differently (section 9).

### `tests/`: the safety net

Each file checks one area by acting like a user: sign up, add a racket, book a stringer, and check the answers. `helpers.ts` holds shared shortcuts. Some important files:

- `sponsor-integrity.test.ts` and `hevini-integrity.test.ts` prove that money, and Hevini itself, can't change the AI's pick.
- `billing-safety.test.ts` covers payments.
- `email.test.ts` covers consent and no double sends.
- `predeploy.test.ts` covers the database safety check.
- `translations.test.ts` fails if any language is missing a phrase.

### `script/`: helpers you run by hand

- `build.ts` packs the app for production.
- `predeploy-check.ts` reads the live database and lists what a deploy would add or delete (section 9).
- `render-email-previews.ts` writes every email as a web page into `.data/email-previews/` so you can look at them.
- `seo-smoke.ts` checks the pages search engines see.

## 4. How a recommendation is made

This is the heart of 10IS. The code is `server/routes/recommend.ts` (the API address) and `server/recommend-engine.ts` (the thinking), 506 lines between them.

### Step by step

1. **The player answers questions** on the Setup screen: racket, level, playstyle, swing speed, arm trouble, hours per week, years playing, spin, preferred feel and string type, and what they used before.
2. **The app sends the answers** to `POST /api/recommend`.
3. **Rate limit.** Each AI call costs money, so visitors who aren't signed in get 8 recommendations an hour and members get 40.
4. **The server gathers facts.** It looks up the racket's specs in the catalogue of 146 rackets: head size, string pattern, stiffness (called **RA**, where higher means stiffer), weight, balance, beam width and the maker's tension range. If the player picked a racket from their own bag, it also fetches the **last restring on that racket and how they said it felt** (too firm, just right, too soft). That is the most useful signal there is.
5. **The server writes a prompt.** A **prompt** is the instruction sent to the AI. `buildPrompt()` writes out the player's profile, the racket specs, the last setup, and a list of technician rules in priority order. Safety comes first: with arm trouble or a stiff frame (RA 67 or more), avoid full stiff polyester and lean to the lower half of the tension range. Then come frame stiffness, string pattern, head size and weight, beam, balance, playstyle, experience and feel. The tension must always stay inside the racket's own range.
6. **The AI answers in a fixed format.** The server asks for JSON only. Then it checks the answer against a **schema** (a strict description of the expected shape). The answer must contain a main setup, alternatives with a reason for each, an explanation, warnings and the 3 to 6 factors that moved the pick. A badly shaped answer is rejected.
7. **Two tries, then the backup.** If the AI call fails or the answer is malformed, the server tries once more. If that fails too, or if no OpenAI key is set at all, it uses `fallbackRecommendation()`.
8. **The pick is saved** in the `recommendation_runs` table, with the answers and a confidence level. The level is "high" when racket, level and string history are all known, "medium" when the racket is known but level or history is missing, and "estimated" without a racket. If the player isn't signed in, the run is remembered in their session, so it can move into their account after sign-up.
9. **Only after saving**, the server records anonymous analytics about which strings were recommended. These later feed the brand Insights reports, shown only in groups of at least 5 players. The code comment says this step "reads the output and never changes it."
10. **The answer goes back** with a `fallback` flag, so the app can say honestly when the backup made the pick.

### The fallback: rules without AI

`fallbackRecommendation()` is a set of plain if-then rules. It always gives the same answer for the same inputs (**deterministic**). In short:

- **Arm comes first.** If the player has arm trouble or the frame is stiff (RA 68 or more), it avoids full polyester (a hybrid with soft crosses, multifilament or gut instead) and drops tension by 2 lbs.
- **Newer players** (under 5 years) don't get full polyester unless they already use it.
- **A stated preference is kept**, unless it's polyester and the arm rule forbids it. Then it becomes a hybrid.
- **The last set's feel outranks everything except the arm.** Too firm: at least 2 lbs lower than last time. Too soft: 2 lbs higher. Just right: same string and tension.
- **Tension always starts in the middle of the racket's range** and is clamped to stay inside it.
- It names real strings (for example Babolat RPM Blast for heavy spin, Wilson NXT for multifilament) and lists the factors that drove the pick, just as the AI does.

**Why the fallback matters:** if OpenAI is down, out of credit or returns nonsense, players still get a sensible, safe setup instead of an error page.

### The integrity rule: the AI's pick is never for sale

10IS earns money from string brands, through sponsored placements and paid Insights, and it is owned by Hevini, which sells rackets and gear. Players will only trust the pick if it can't be bought. The code enforces this in several ways, and tests check each one:

- **The pick is made and saved before any sponsor code runs.** `shared/sponsor-fit.ts` receives a frozen (unchangeable) copy and can only return a separate "sponsored" box shown beside the pick.
- **A sponsored string must pass the same safety rules** (no stiff poly for injured arms or stiff frames), must be a type the technician recommended, and must score at least 70 on fit. Money only breaks ties between strings that already fit.
- **Paid players never see sponsored placements.**
- **The technician's own pick is never sold back** as a sponsored slot.
- **Only verified brands are served**, and a campaign stops when its monthly budget runs out.
- **Hevini gets no special treatment.** Hevini can't buy the sponsored slot, its shop is listed in plain price order and labelled as our own shop, and the AI pick never mentions Hevini or a player's perk.
- **Stringers can't pay to rank higher.** The stringer list is sorted by distance only, in every country.

The tests are `tests/sponsor-integrity.test.ts`, `tests/hevini-integrity.test.ts` and the "ranks by distance only" test in `tests/worldwide.test.ts`. They run on every proposed change (section 9). If anyone, human or Claude, breaks the rule by accident, the change can't be merged.

## 5. Finding and booking a stringer

**Finding** (`server/routes/stringers.ts`, `server/nearby.ts`, `server/places.ts`):

1. The player gives a location: a US ZIP code, a town abroad, or "use my location" for that one search.
2. The server combines two lists: shops that joined 10IS, and every stringer Google Places knows nearby.
3. It sorts them **by distance and nothing else**. Ties are broken by name so the order is stable. A shop's plan never moves it.
4. Free accounts see the nearest 3, and Pro and Club members see all of them.
5. Abroad, distances are in kilometres (except the UK), and Google returns names in the player's language.

Locations are looked up offline first, for privacy: a US ZIP list, and a list of world towns (the `all-the-cities` package). Only the town is stored, never a person's exact position.

**Booking** (`server/routes/shops.ts`, 32 API addresses):

1. The player opens a 10IS shop's page and sends a booking request. They can attach the recommended setup ("Book this setup").
2. The booking moves through statuses: `requested`, `accepted`, `in_progress`, `ready`, `collected`, or `cancelled` or `declined`. Each change is logged with a time.
3. The shop works from a **job queue** in its console (`/shop`). The player sees live status, gets emails at key steps, and gets one pick-up nudge if the racket sits ready for a few days.
4. **The player pays the shop at pick-up.** 10IS doesn't take money for the restring itself.
5. A free shop can take 20 app bookings a month (walk-ins are unlimited). Shop Pro ($39 a month) removes the limit.

**Walk-ins and claim codes:** when a customer walks in without the app, the shop logs the job. The customer gets a code or link, and claiming it (`/api/claim/:code`) puts the job into their 10IS bag, history and reminders. This is how shops bring their existing customers into 10IS.

**Inviting a stringer:** a player can send their own stringer a link that opens shop sign-up. That fills the map one stringer at a time, including in countries with no 10IS shops yet.

## 6. Payments and plans

Plans and limits live in `shared/tiers.ts`, and payments in `server/routes/billing.ts`.

**Player plans:** Free (3 rackets, the latest 3 history entries per racket, top 3 stringers), Pro ($6.99 a month or $49 a year), Club ($12.99 or $99, adds the AI chat) and Pro Lifetime ($149, one payment, on sale until 31 January 2027). Early $4.99 one-time Pro buyers keep Pro for good. Paid plans also remove sponsored placements and include the Hevini member perk (see below). Yearly and Lifetime members get the perk from day one. Monthly plans get it once they've paid $20: the 3rd month of Pro or the 2nd of Club.

**Business plans:** Shop (free), Shop Pro ($39 a month), Shop Club ($99 a month, sold directly). For brands: Listing (free), Insights ($490 a month), Partner ($1,990 a month).

**How a payment works:**

1. The player taps Upgrade. The server asks Stripe for a **checkout session**, a one-time payment page hosted by Stripe.
2. The player pays on Stripe's page. Card details go to Stripe, never to 10IS.
3. Stripe sends the player back to a success page, and the server checks the payment with Stripe directly before upgrading the account.
4. Separately, Stripe sends a **webhook** to `/api/webhooks/stripe`. A webhook is Stripe's server calling ours to say something happened: a payment completed, a subscription was cancelled, a card failed.

**Two safety rules for the webhook** (both in `CLAUDE.md`):

- **It must check the signature.** Anyone on the internet could send a fake "payment completed" message to that address. Stripe signs each real message with a secret only Stripe and our server know (`STRIPE_WEBHOOK_SECRET`). The code calls Stripe's `constructEvent()`, which rejects anything without a valid signature. A fake message gets an error and changes nothing.
- **It must be safe to receive twice.** Stripe retries when it isn't sure a message arrived, so the same event can come more than once. The handlers are written so a repeat changes nothing extra. For example, an upgrade that's already applied isn't logged again.

**The Hevini member perk:** Pro and Club members get a personal hevini.com code for $20 off orders of $100 or more. 10IS creates the code in Shopify through its Admin API, checks it's live before showing it, and deletes it when the plan ends. Each code works for at most 12 orders, so a leaked code can't be abused for long. Every new sign-up also gets a one-use $10 welcome code for a first order of $50 or more.

**Test money only outside production:** Stripe has test keys (starting `sk_test_`) that use fake cards and move no money. Only production uses live keys.

## 7. Emails: consent and dry-run safety

The email code lives in `server/email/` and `server/reminder-mailer.ts`, and every email comes from hello@10is.app. There are two kinds:

- **Service emails:** restring reminders, booking updates, pick-up nudges, password resets and the member-code email. These are part of the product, so a marketing opt-out never blocks them. Reminders can still be switched off in account settings.
- **Marketing emails:** the welcome series (days 0, 2, 5 and 11 after sign-up, different for players and stringers) and the weekly string check. They go only to people who ticked the box on sign-up.

**The safety layers, and why each exists:**

1. **Consent is checked twice.** Marketing emails need the `email_marketing` opt-in, and the code checks it again right before each send (`stillOptedIn()`), in case the person unsubscribed while the run was going. The weekly email only goes to people who ticked the box from 3 December 2026, when its wording promised a weekly email. *Why:* sending marketing to someone who didn't agree is illegal in many places and damages trust.
2. **The box isn't pre-ticked in Europe.** In the US the box starts ticked. In the UK, the EU, the EEA (the EU plus Norway, Iceland and Liechtenstein) and Switzerland it starts unticked, because the law there (GDPR and the UK's PECR) only counts a box the person ticked themselves.
3. **A postal address is required.** US law (CAN-SPAM) requires a real postal address in marketing email. If `COMPANY_POSTAL_ADDRESS` isn't set, the welcome and weekly emails pause on their own. Reminders and booking emails keep going.
4. **One-click unsubscribe.** Every email carries a `List-Unsubscribe` header, so mail apps show an Unsubscribe button that works in one click.
5. **Dry run by default.** Without `RESEND_API_KEY`, nothing is sent at all. The code only writes "would send X to user N" in the log. Your laptop and the tests can never email real people.
6. **No double sends (the ledger).** Before sending, the code claims the email's **dedupe key** (a unique name such as "welcome step 2 for user 14") in the `email_sends` table. Only one claim can win, even if two timers or two servers try at once. The same key goes to Resend as an **idempotency key**, so even if the server crashes between "sent" and "recorded", Resend won't send it twice.
7. **At most one marketing email a day** per person.
8. **Test sends go to the admin only.** The admin "send test" button sends every design, marked `[Test]`, only to the address of the admin who pressed it.
9. **An off switch.** Setting `EMAIL_PROGRAM_PAUSED=1` in Railway pauses the welcome and weekly emails without touching reminders or bookings.

Emails go out in the account's language (English, Spanish, French or German), except the hevini.com code emails, which stay in English for a US store priced in dollars.

## 8. The admin dashboard (command centre)

At `/admin`, the code is `client/src/admin/` (screens) and `server/admin/` (numbers). It has eight sections: **Home**, **Customers**, **Markets**, **Revenue**, **Engagement**, **Email**, **Investors** and **Setup**. Setup shows which outside services are connected, without ever showing a key.

**Who can get in:** every `/api/admin` address is protected by `requireAdmin` in `server/auth.ts`. The server checks, on every request, that the signed-in account is marked as an admin. Hiding the screens isn't enough, because anyone can type an address. The account named in `ADMIN_EMAIL` is made an admin when the server starts, and an admin can grant or remove admin rights for others (but can't remove their own). `tests/admin-security.test.ts` checks that signed-out and non-admin users are refused.

`docs/command-centre.md` explains each number on the dashboard.

## 9. How a change goes from code to live

1. **A branch.** Work happens on a **branch**, a separate copy of the code where changes don't affect anyone. `main` is the branch that is live.
2. **A pull request (PR).** When the work is ready, it's proposed as a pull request on GitHub: "please pull these changes into `main`". The PR shows exactly which lines changed. So far 26 PRs have been merged.
3. **CI checks it.** **CI** (continuous integration) means GitHub automatically runs checks on every PR (`.github/workflows/ci.yml`): it installs everything fresh, runs the TypeScript check (`npm run check`), then runs all 368 tests. `main` is protected: a PR can't be merged until this check, called `check-and-test`, is green.
4. **Review and merge.** Someone reads the change, ideally clicks through it in a preview, and merges it. GitHub requires the tests to pass, but not a second person's approval, so the review is up to you.
5. **Railway deploys.** When `main` changes, Railway builds the app (`npm run build`), then starts it with `npm run db:push && npm start`. Railway waits for `/api/health` to answer before sending players to the new version.

### Why the database check matters

`npm run db:push` runs `drizzle-kit push --force`. It makes the live database match `shared/schema.ts` **exactly**:

- A table or column in the file but not in the database is **added**. That's safe.
- A table or column in the database but **not in the file is deleted, with its data**. `--force` means it doesn't ask first.

So renaming a column in the code looks to the tool like "delete the old column, add an empty new one". The data is gone. This has caused trouble twice:

- **23 November 2026 (commit `f4016d7`):** the login session table wasn't in the schema file, so every deploy deleted it and logged everyone out. Fixed by telling Drizzle to leave `user_sessions` alone (`drizzle.config.ts`).
- **3 December 2026 (commit `d11ae4a`):** a new column marked UNIQUE on the bookings table, which already had rows, made the deploy stop and ask whether to wipe the table. Fixed by using a unique index instead.

That's why the rules in `CLAUDE.md` say: never rename or remove a column in one step. Add the new one, move the data, and remove the old one in a later deploy. Run the **predeploy check** before merging any schema change. `npm run predeploy:check` opens the live database read-only and lists exactly what a deploy would add and delete. If the list of deletions isn't empty, don't merge.

## 10. How Claude sessions and worktrees fit in

Almost all of 10IS was written by Claude, in sessions you start in the Claude app. A few ideas make that work safely:

- **`CLAUDE.md`** is a notes file at the top of the repository. Every Claude session reads it first. It holds the commands, the database warnings, the email and payment rules and the working style. It's how rules survive from one session to the next.
- **`docs/status.md`** is a shared log. Two Claude accounts work on this code, so each session reads it before starting and adds an entry when it finishes: what changed, what's half-done, what's next.
- **Worktrees.** A **worktree** is a second folder holding the same repository on a different branch. Several Claude sessions can work at the same time, each in its own worktree on its own branch, without overwriting each other. Each one ends with a PR.
- **Sessions that start sessions.** A session can hand a side task to a new session (this guide was written that way). The results come back as PRs and status-log entries, not as unreviewed changes to `main`.
- **Helpers outside the repository.** On your Mac, the `.claude/` folder holds a preview setup (`launch.json`, used to click through the app in the browser pane) and a `schema-guard` reviewer that checks schema changes. That folder is ignored by git, so it isn't in the shared code.

What this means for you: Claude writes fast, but you are the one who decides what's merged. The tests, CI, the predeploy check and the status log are what make that decision safe. Section 11 lists the rules behind them.

## 11. The main safety rules and why each exists

| Rule | Why |
| --- | --- |
| Never rename or remove a database column in one step. Run the predeploy check before merging schema changes. | `drizzle-kit push --force` deletes data that isn't in the schema file, with no undo (section 9). |
| Never add `user_sessions` to the schema. | It belongs to the login system. Adding it to the schema, or leaving it out of the exclusion list, logs everyone out. |
| A new UNIQUE column on a table with rows: use a unique index. | Otherwise the deploy stops and asks to wipe the table. |
| After any schema change: `npm run db:generate`, then `npm test`. | Local and test databases are built from the `migrations/` files, so they must be updated. |
| Never contact real people from tests or local work. Test sends go only to the company's own inbox. | An email can't be unsent, and unwanted email is illegal and hurts trust. |
| Every sender keeps its dry-run default, dedupe key and idempotency key. | These stop accidental sends and double sends. |
| Marketing needs opt-in, checked right before send, plus the postal address. | US law (CAN-SPAM), and GDPR and PECR in the UK and Europe. |
| Stripe test keys only outside production. The webhook verifies signatures and is safe to receive twice. | Real money must only move in production, and fake or repeated messages must never upgrade anyone. |
| Never read or print `.env`. | `.env` holds the secret keys. The repository is **public** on GitHub, so anything committed can be read by anyone. `.env` is listed in `.gitignore` so git never saves it. `.env.example` lists the key names with no values. |
| The AI's pick is never for sale, and ranking is by distance only. | Trust is the product. Tests enforce it on every change. |
| `npm run check` must pass, and user-facing changes get three review passes and a click-through at phone width. | Most players use phones, and AI-written code needs checking like anyone's. |
| Read and update `docs/status.md`. | Two Claude accounts and many sessions work on the same code. |
| Ask before running any `railway` command against production other than the read-only check. | Production holds real customers' data. |

## Glossary

- **API / API route:** an address on the server that returns data instead of a web page, such as `GET /api/bag`.
- **Branch:** a separate line of changes in git. `main` is the live one.
- **CAN-SPAM:** the US law on marketing email: honest sender, an unsubscribe link, and a postal address.
- **CI (continuous integration):** automatic checks that run on every proposed change.
- **Client:** the part of the app that runs in the browser.
- **Commit:** one saved set of changes, with a message describing it.
- **Component:** a reusable piece of screen in React.
- **Cookie / session:** a small signed ticket the browser keeps so the server knows who you are between requests.
- **Dedupe key:** a unique name for one email to one person, used to make sure it's sent once.
- **Deploy:** putting a new version of the code live.
- **Deterministic:** always gives the same output for the same input.
- **Drizzle / ORM:** a tool that lets code describe and query database tables in TypeScript.
- **Dry run:** going through the motions without doing the real thing, such as logging an email instead of sending it.
- **Entitlements:** what a plan allows (unlimited rackets, chat, no sponsored slots).
- **Environment variable:** a setting given to the server from outside the code, such as an API key. Set in Railway, or locally in `.env`.
- **GDPR / PECR:** European and UK laws on personal data and marketing consent.
- **Git / GitHub:** git saves the history of the code, and GitHub hosts it online with pull requests and CI.
- **Idempotent / idempotency key:** safe to do twice. Repeating it changes nothing more. The key is the label that lets a service spot a repeat.
- **JSON:** a plain text format for data.
- **Migration:** a file recording one change to the database's structure.
- **PGlite:** Postgres packed into a file, for local work and tests.
- **Postgres:** the database.
- **Production:** the live app real people use (10is.app). Its opposite is local or test.
- **Prompt:** the instruction sent to an AI model.
- **Pull request (PR):** a proposed change, shown line by line, that runs CI and is merged when approved.
- **Railway:** the hosting company that runs the server and database.
- **Rate limit:** a cap on how often someone can call an address, such as 8 recommendations an hour.
- **RA:** a racket stiffness rating. Higher means stiffer and harsher on the arm.
- **Repository (repo):** the folder of code and its history, here `teamhevini/ai-racket-tech`.
- **Schema:** the description of the database tables (`shared/schema.ts`), or the expected shape of some data.
- **Server:** the program on Railway that holds the rules and talks to the database.
- **SQL:** the language databases understand.
- **Test (automated):** a small program that uses the app and checks the result.
- **TypeScript:** JavaScript with data labels that are checked before running.
- **Webhook:** another service calling our server to report an event, such as Stripe reporting a payment.
- **Worktree:** an extra folder of the same repository on another branch, so sessions don't collide.

## Try it yourself

Each exercise takes 5 to 20 minutes. Do them in a worktree or on a branch, never against production.

**1. Run the app on your laptop.** In a terminal, in the project folder:

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5000. With no `DATABASE_URL`, it uses PGlite in `.data/pglite`. Without an OpenAI key, recommendations come from the fallback. Make one and look for the note "Our AI technician was busy, so this is a safe baseline": that's the fallback at work.

**2. Run the tests.**

```bash
npm test
```

You should see `Tests 368 passed`. It takes 30 seconds to a few minutes, depending on how busy the machine is. Then run just one file:

```bash
npx vitest run tests/hevini-integrity.test.ts
```

**3. Read one test.** Open `tests/hevini-integrity.test.ts`. Find the test "labels Hevini's offer as our own shop and keeps it in plain price order". Read it as a story: it makes two retailers, Hevini at $21 and another shop at $17, lists the same string, then checks the cheaper shop comes first. Now change `1700` to `2500`, run the file again and watch it fail. Then undo your change.

**4. Find a rule in the code.** Open `server/recommend-engine.ts` and search for `armSafe`. Find the line that lowers tension by 2 lbs for an injured arm or a stiff frame. Then find the same rule written in words in the AI prompt above it.

**5. Look at every email.**

```bash
npx tsx script/render-email-previews.ts
```

Open the files in `.data/email-previews/` in your browser.

**6. Follow one request.** With the app running, open your browser's developer tools (right-click, then Inspect, then the Network tab), go to the Bag page and find the request to `/api/bag`. Then open `server/routes/bag.ts` and find the code that answered it.

**7. See what a deploy would change.** Read `script/predeploy-check.ts` and find the two lists, things to add and things to drop. Ask Claude to explain what would happen if `shared/schema.ts` lost one column.
