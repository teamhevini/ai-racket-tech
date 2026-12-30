# Wording review: whole 10IS site (December 2026)

Every wording change in this branch, before and after, grouped by page. Nothing here is live until the PR is merged.

**What was checked:** every English string in `client/src/i18n/locales/en/*.json`, the copy written straight into `client/src/pages`, `client/src/features` and `client/src/components`, the page title and description in `client/index.html` and `client/public/manifest.webmanifest`, and the email wording in `server/email`.

**What was left alone on purpose:** prices and plan names, the Privacy and Terms pages (legal text, no typos found), i18n keys, placeholders like `{{count}}`, and anything that would change what a feature does. Most of the site was already plain after the redesign and the earlier pass (PR 22), so this is a short list.

**Integrity rule:** no change makes Hevini look better. The two Hevini lines that changed (on How we rank and in the member-code email) keep their full meaning: Hevini gets no better place and is always labelled.

---

## Racket setup (the 11 questions and the result page)

| Where | Before | After | Why |
|---|---|---|---|
| Question 3, "How long have you played?" | Full polyester is hard on developing strokes, so this matters. | Full polyester is hard on developing strokes. | "So this matters" tells you how to read the line instead of adding anything. |
| Result, "Good confidence" note | Tuned to your frame and game. Tell us your current strings next time for an even sharper result. | Tuned to your frame and game. Add your current strings next time for a closer match. | "An even sharper result" is sales talk. |
| Result, "Estimated" note | We didn't have your racket's specs, so this is a well-reasoned estimate. | We didn't have your racket's specs, so this setup is an estimate. | "Well-reasoned" praises our own work and can't be checked. |
| Result, under "Also worth trying" | Strings are personal, so treat this as where to start, not the final word. A week or two after… | Strings are personal, so treat this as a starting point. A week or two after… | Drops the "not X" half; the rest of the line is unchanged. |

## Stringers (search page)

| Where | Before | After | Why |
|---|---|---|---|
| Error title when search fails | Search is resting | Search is down | Plainer. "Resting" hides that it's broken. |

## Rackets: catalog and compare

| Where | Before | After | Why |
|---|---|---|---|
| Compare page heading | How they *actually* play | How they *play* | "Actually" argues with a claim nobody made. |
| Compare page browser tab | Compare tennis rackets: how they actually play \| 10IS | Compare tennis rackets: how they play \| 10IS | Same. |
| Racket catalog, search description | Head size, pattern, stiffness and tension range for every current frame — and what to string it with. | Head size, pattern, stiffness and tension range for every current frame, and what to string it with. | Em dash. |

## Strings guide

| Where | Before | After | Why |
|---|---|---|---|
| "Not sure which string?" link | Get a free setup for your racket, swing and arm in 60 seconds. | Answer 11 quick questions and get a free setup for your racket, swing and arm. | "60 seconds" is not measured. "11 quick questions" is what the Home page already says. |

## Page not found

| Where | Before | After | Why |
|---|---|---|---|
| 404 text | This page doesn't exist. Head back home to find what you need. | This page doesn't exist. | The buttons right below already offer Home and a setup. |

## Payment and feedback messages

| Where | Before | After | Why |
|---|---|---|---|
| Payment didn't confirm | If you were charged, your plan will still activate within a few minutes — or contact us and we'll fix it. | If you were charged, your plan will still activate within a few minutes. If it doesn't, contact us and we'll fix it. | Em dash; the "or" read as a choice. |
| After rating a setup | Thanks — that helps us tune the next setup. | Thanks. That helps us tune your next setup. | Em dash. |

## AI technician chat (Club)

| Where | Before | After | Why |
|---|---|---|---|
| Chat greeting | Hi! I'm your AI racket technician. Ask me anything about strings, tension, setups or racket specs. | I'm the 10IS AI racket technician. Ask about strings, tension, setups or racket specs. | Drops the chatbot "Hi!" and "anything". |
| Locked chat (non-Club) | Live chat with our AI racket technician is part of 10IS Club — ask about tension, string swaps, arm pain or a frame you're eyeing. | Live chat with our AI racket technician is part of 10IS Club. Ask about tension, string swaps, arm pain or a frame you're eyeing. | Em dash. |
| Chat error | No reply came through — please try again. | No reply came through. Please try again. | Em dash. |

## How we rank (`/business/how-we-rank`)

This page is a disclosure, so meaning is kept word for word where it matters. Most changes are punctuation.

| Where | Before | After | Why |
|---|---|---|---|
| Intro | This page explains, in plain English, exactly where that money does and doesn't reach. | Here is where that money reaches, and where it doesn't. | Describes the page instead of saying the thing. |
| "No one can pay to change it" | Your recommendation — the primary setup and the "Also worth trying" alternatives — is generated… | Your recommendation (the primary setup and the "Also worth trying" alternatives) is generated… | Em dashes. |
| The sponsored slot | …pay to show one string to players it genuinely suits. | …pay to show one string to players it suits. | "Genuinely" adds nothing; the rules below say what "suits" means. |
| Safety check rule | …same safety checks as your setup — for example, no stiff polyester… | …same safety checks as your setup, for example no stiff polyester… | Em dash. |
| Where-to-buy links | …cheapest first — never by commission — and every outbound link… | …cheapest first, never by commission, and every outbound link… | Em dashes. |
| Shops in the directory | Shop Pro is a toolset — unlimited bookings, history, insights — not a ranking boost. The "Verified shop" badge marks shops on Shop Pro; it's a badge, not a boost, and never changes the order. | Shop Pro adds tools (unlimited bookings, history and insights) and never moves a shop up the list. The "Verified shop" badge marks shops on Shop Pro and never changes the order. | "Not a boost" was said twice in two sentences. Same promise, said once. |
| Hevini in Where to buy | …sorted by stock and price like every other retailer. No boost, no hiding. | …sorted by stock and price like every other retailer. | The sentence before already says it's treated like every other retailer. |
| Your data | …can see insights — how often a string is recommended, who re-strings with it, how it's rated. | …can see insights: how often a string is recommended, who re-strings with it and how it's rated. | Em dash. |
| The rules we follow | …guidance on native advertising — paid placements must be clear and conspicuous, and material connections disclosed — as well as… | …guidance on native advertising (paid placements must be clear and conspicuous, and material connections disclosed), as well as… | Em dashes. Legal references unchanged. |

## Shop console (for stringers)

| Where | Before | After | Why |
|---|---|---|---|
| Customers, nobody due | When an app player's strings go dead, they get a one-tap "Rebook with you" in their 10IS app. No texts, no emails, no outreach from you. They come back when it's genuinely time. | When an app player's strings are due, they get a one-tap "Rebook with you" in their 10IS app, so you don't have to text or email them. | Three "no"s and "genuinely". "Are due" is what the app actually checks (the restring schedule). |
| Customers, Shop Pro upsell | Shop Pro flags regulars whose strings are past their best and puts a one-tap rebook with you in their app. No spam, just the right nudge. | Shop Pro flags regulars whose strings are due and puts a one-tap rebook with you in their app. | Slogan ending; "due" as above. |
| Insights, Shop Pro upsell title | See what your shop is really doing | See how your shop is doing | "Really" suggests the free view hides something. |
| Racket link for a walk-in | They get a reminder when these strings are past their best, with one tap to book you again. | They get a reminder when these strings are due, with one tap to book you again. | Same "due" wording as above. |
| Toast when a racket is picked up | {{name}} picked it up. Nice work | {{name}} picked it up | Filler cheer. |

## Brand portal (for string companies, racket brands and retailers)

| Where | Before | After | Why |
|---|---|---|---|
| Brand sign-up card | …manage your catalog, reach players your products genuinely fit, and see honest, aggregated demand. | …manage your catalog, reach players your products fit, and see aggregated demand. | "Genuinely" and "honest" are self-praise. |
| Overview, upgrade button | Unlock Insights | Get Insights | Matches "Get Shop Pro" and "Get Pro" elsewhere. Plan name unchanged. |
| Plan, after paying | You're on {{plan}}. Welcome aboard. | You're on {{plan}}. | Filler. |
| Plan, rules for players | …sponsored placements only reach players your string genuinely fits. | …sponsored placements only reach players your string fits. | "Genuinely". |
| Sponsored, how it works | Only to players your string genuinely fits: same safety rules as the technician, fit score of 70 or more. | Only to players your string fits: same safety rules as the technician, fit score of 70 or more. | "Genuinely"; the fit rule right after it says what fits means. |
| Sponsored, reach note | A bigger budget or higher bid can't change this number. Only players the string genuinely fits ever see it. | A bigger budget or higher bid can't change this number. Only players the string fits ever see it. | Same. |

## Home screen app listing (`manifest.webmanifest`)

| Where | Before | After | Why |
|---|---|---|---|
| App description | Your rackets, your strings and your stringer in one place: AI string setups, restring reminders and online booking. | AI string setups for your racket, restring reminders and online booking with your stringer. | Two lists of three back to back said the same thing twice. |

The page title and description in `client/index.html` are already plain and stay as they are.

## Emails

The English below is the source. Spanish, French and German versions of the same lines were changed to match.

### Player welcome series

| Email | Before | After | Why |
|---|---|---|---|
| Welcome (day 0), step 3 | One email per set of strings, when they're past their best. Never spam. | One email per set of strings, when they're past their best. | "Never spam" is a promise nobody asked for. |
| Add your racket (day 2) | …10IS really starts working once it knows your frame. | …10IS starts working once it knows your frame. | "Really". |
| Your stringer (day 11) | When a reminder lands, you book them in two taps, follow the job live… | When a reminder lands, you book them from it, follow the job live… | "Two taps" was in this email four times. The headline and subject keep it. |
| Your stringer (day 11), invite line | It's free for shops, and they'll thank you for it. | It's free for shops. | A promise on the stringer's behalf. |
| Stringer joined | They're in your stringers now, so your next restring is two taps: pick a day, drop it off, and watch it go from queue to ready. | They're in your stringers now: pick a day, drop it off, and watch it go from queue to ready. | "Two taps" again; the preview line keeps it. |
| Stringer joined, closing line | Thanks for bringing them on. Every stringer who joins makes 10IS better for the players around you. | Thanks for bringing them on. | The second sentence could sit in any app's email. |
| Weekly tips, hybrid tip | …a soft multi or gut cross for comfort. Best of both. | …a soft multi or gut cross for comfort. | Slogan ending. |

### Stringer welcome series and weekly

| Email | Before | After | Why |
|---|---|---|---|
| Welcome (day 0) | Players book you in two taps and see live status, so the "is it ready?" texts stop. Every job lands in their racket's history, and when those strings die, their reminder sends them straight back to you. | Players book you in the app and see live status, so they don't need to text you to ask if it's ready. Every job lands in their racket's history, and when those strings are due, their reminder sends them straight back to you. | "The texts stop" overpromises. Matches the wording already on the Open your shop page. |
| Share your link (day 2), Instagram step | Players tap it, pick a string and a drop-off time. Done. | Players tap it, then pick a string and a drop-off time. | "Done." as a beat. |
| Share your link (day 2), counter card step | "Book your next restring at…" Walk-ins become regulars. | "Book your next restring at…" with your link underneath. | "Walk-ins become regulars" is a promise, and it repeats the next email's headline. |
| Weekly shop summary | 3 rackets off the machine in the last seven days. Nice work. | 3 rackets off the machine in the last seven days. | Filler cheer. |

### Hevini member code (English only)

| Email | Before | After | Why |
|---|---|---|---|
| Member code, last line | One promise: Hevini never gets special treatment inside 10IS. Your string pick and the where-to-buy list never favour Hevini, and if Hevini ever appears there it says "our own shop". | Hevini never gets special treatment inside 10IS: your string pick and the where-to-buy list never favor Hevini, and if Hevini appears there it says "our own shop". | Drops the "One promise:" lead-in. "Favor" uses the US spelling found everywhere else on the site. Same promise. |

---

## Spanish, French and German

Only lines whose English meaning changed were updated. Lines where the English only lost an em dash were left alone.

**Please have a native speaker check these.** They were reworded, not just shortened:

- Shop console: the "nobody due" note, the Shop Pro customers upsell and the walk-in racket link (`console.json`: `customers.dueBody`, `customers.upgradeBody`, `claim.body`). "Due" is now "le toca encordar" (es), "arrive à échéance" (fr) and "fällig" (de).
- Setup result: the "Good confidence" and "Estimated" notes (`setup.json`: `rec.confidence.medium.body`, `rec.confidence.estimated.body`).
- Stringer search error title (`stringers.json`: `error.resting`): "La búsqueda no funciona", "La recherche est en panne", "Die Suche ist ausgefallen".
- How we rank: the intro and the "Shops in the directory" paragraph (`pricing.json`: `rank.intro`, `rank.p8`).
- Emails (`server/email/strings.ts`): the stringer welcome intro, the "Your stringer" body, and the counter-card step in "Share your link".

The rest were only cut short (a final sentence or a word like "really" removed), which is low risk.

## Checks run

- `npm run check` passes and all 416 tests in `npm test` pass.
- At 390px wide, these pages have nothing wider than the screen: Home, Setup, Stringers, Rackets, Compare, Strings guide, Pricing, Business, How we rank and the 404 page. The chat panel shows the new text.
- All 18 email previews render (`npx tsx script/render-email-previews.ts`) with the new lines.
- Shop console at 390px, signed in as the two demo shops (`SEED_DEMO=1`): Queue, Customers, Insights, Settings, Billing, a walk-in job sheet and the "picked it up" toast. The Shop Pro view shows the new "due" note and the racket-link text, and the free view shows both upsells. Nothing is wider than the screen.
- Not clicked through: the brand portal. Every change there makes a line shorter, so nothing new can overflow.

## Found but not changed (for later)

- **Racket review summaries** ("Great if… / Skip if…") and the "What to string it with" reasons come from `shared/racket-evidence.ts` and `shared/string-guidance.ts`, outside this pass. The earlier check (Dec 9) found repeated sentence shapes there. Fixing them means rewriting the research notes, which is a separate job.
- **AI instructions** in `server/recommend-engine.ts` and `server/routes/chat.ts` shape what the AI writes in each setup. They aren't on-page copy, so they're outside this pass, but they decide how much of the site's text reads.
- **Brand insights** show "5 or more players" as typed-in text in five places instead of reading the privacy setting. That's a code fix, not wording.
- **"Two taps"** still shows up across the app and emails. It's accurate, so it stays where it's the main point of a line.
