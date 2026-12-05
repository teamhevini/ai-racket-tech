# CAS 1 of 3: Players

*Part of CAS, the 10IS customer acquisition set. Start with the [index](README.md). December 2026.*

**The aim:** get tennis players in the home metro to sign up, add their racket and turn reminders on, so that when their strings are due they book a local 10IS stringer. Social media keeps working nationally. Everything else in this playbook is aimed at the home metro, where a player who opens the app finds a stringer nearby.

**Target for the first 90 days:** 400 signups in the home metro, 200 of them "activated" (racket saved and reminders on), and 60 bookings or claimed walk-in jobs. That's a bottom-up count for a winter start: about 60 from walk-in links, 120 from six clinics or team visits, 100 from club newsletters and cards, 50 from coaches, 50 from local creators and ambassadors, 50 from search and local social. Spring should double it.

---

## 1. What a player gets (say only this)

All true on `main` today:
- **An AI string setup for their racket and game,** free. The pick is never for sale and never favours Hevini.
- **A bag** for their rackets (3 free, unlimited on Pro), with each racket's restring history.
- **A reminder when the strings are due,** worked out from hours played and string type, by email and in the app, with a calendar export.
- **The nearest stringers in one list,** nearest first: every 10IS shop within 30 miles plus the nearest other stringers Google knows about (3 on Free, all on Pro). Paying doesn't change the order.
- **Book a restring in two taps** at a 10IS shop, with live status ("accepted", "ready").
- **Free tools** anyone can use without an account: string tension calculator (`/tools/string-tension`), restring-frequency calculator (`/tools/restring-frequency`), 140+ racket pages with specs and tension (`/rackets`), and string guides (`/strings`).
- **Nothing to download:** it works in the phone's browser and can be added to the home screen.
- **Paid plans:** Pro $6.99/month or $49/year; Club $12.99/month or $99/year (adds the live AI technician chat). Both are ad-free.

**Don't say yet** (see the index, "Before you start"):
- **The Hevini member perk** ($20 off every hevini.com order of $100+ for Pro and Club) and the **$10 welcome code** are on the unmerged branch `claude/hevini-perk-d22ed5`. Today's `main` still sends a percentage welcome code, and hevini.com is still behind a password. The perk can go live before the store opens: members see "Coming soon" and their codes wait in 10IS until the Shopify settings are added. Until hevini.com opens, mention the perk as "from the day the shop opens" and never print a code someone can't use.
- **Free sample restrings from brands.** The feature exists, but no brand programme is running.
- **"Invite a friend" rewards.** There's no player-to-player referral feature yet (section 9).

---

## 2. The player funnel, and what "acquired" means

A player who signs up and never comes back is not a customer. Count a player as **acquired** only when they're **activated**:

| Step | Definition | Where to see it |
|---|---|---|
| Visit | Landed on 10is.app | Umami / Google Analytics |
| Signup | Created an account | /admin → Customers |
| **Activated** | Saved a racket **and** has reminders on | /admin → Engagement (saved rackets, reminders) |
| Returned | Active again 30+ days after signup | /admin → Investors → retention cohorts |
| Booked | Booked a 10IS shop, or claimed a walk-in job | /admin → Engagement → booking funnel |
| Paid | Pro, Club or Lifetime | /admin → Revenue |

The 10IS welcome emails (days 2, 5 and 11) already push each signup towards activation: add your racket, log your last restring and switch on reminders, book your stringer. They're only sent to players who ticked the email box at signup, so **keep that box ticked by default** and keep its wording honest.

---

## 3. Channel map: where each player comes from

Ranked by how much each is worth to one founder in the first 90 days.

| # | Channel | Why it works | Hours a week |
|---|---|---|---|
| 1 | **Stringers' walk-in links** | The stringer texts their own customer at the moment the racket is ready. No cost, high trust, and it's already in the right place. | Covered in the [stringer playbook](stringers.md) |
| 2 | **Clubs and public tennis centres** | One yes reaches hundreds of members via a newsletter, a counter card, a notice board. | 3 |
| 3 | **Coaches** | Coaches are asked "what string should I use?" every week. 10IS answers it for them. | 2 |
| 4 | **Hevini's ambassador list** | 938 people who applied to be Hevini ambassadors (section 7). | 1-off |
| 5 | **Local tennis creators** | Trusted voices in the metro; some may be on the ambassador list. | 1 |
| 6 | **Leagues, school and college teams** | Whole squads restring at the same time, before the season. | 1 |
| 7 | **Search (SEO)** | City, shop, racket and string pages already exist and are indexed. | 1 |
| 8 | **Social media (keep going)** | It's what has worked so far. | as now |
| 9 | **Small paid tests** | Learn the cost of a signup in the metro. Strict limits. | 0.5 |

---

## 4. Clubs and public tennis centres

**Who:** private clubs, public tennis centres and parks departments, YMCAs and gyms with courts, indoor bubbles. **Who to ask for:** the director of tennis or head pro (not the general manager). Find them on the club's website ("Staff" or "Tennis") and on LinkedIn.

**The ask, in order of size:**
1. A line in the next member newsletter (copy below).
2. A counter card with a QR code at the front desk or pro shop.
3. A 20-minute "string clinic" by you: bring 3 rackets, show what tension and string type change, and set up members' bags on their phones. This is the best one. Members sign up on the spot.
4. If the club strings in-house: open its 10IS shop (the club's walk-ins then flow in through links).

**What the club gets:** a free tool for members that keeps their rackets playable, a stringer list that's honest (nearest first; nobody pays to move up), and a free clinic. Nothing for sale.

### Cold email to a director of tennis

**Subject:** A free string clinic for [club] members

> Hi [first name],
>
> I'm [name] from 10IS, a free tennis app made in Maryland. It gives players an honest string and tension setup for their racket and reminds them when their strings are due, then shows the nearest stringers, nearest first. Nobody can pay to be the recommendation.
>
> I'd like to run a free 20-minute string clinic for your members this [month]: what string type and tension actually change, and how to tell when strings are dead. Members leave with their rackets set up in the app.
>
> Would a weekday evening or a Saturday morning suit better?
>
> [Name], 10IS · Hevini Sporting · [postal address]
> *If this isn't for you, reply "no" and I won't email again.*

**Follow-up 1 (day 4):** "Hi [first name], one more line on this: [N] players near [club] already use 10IS *(only if the number is real; otherwise leave this sentence out)*, and the clinic is free with nothing to sell. Happy to send a one-paragraph blurb for your newsletter instead if that's easier."

**Follow-up 2 (day 10):** "Last one from me: here's the blurb, in case it's useful. [paste the newsletter blurb]. Thanks either way."

### Newsletter blurb to give clubs (copy and paste)

> **Are your strings dead?** Most players restring far less often than they should. 10IS, a free app made in Maryland, sets up the right string and tension for your racket and game, reminds you when your strings are due, and shows the nearest stringers. Nothing to download: 10is.app

### Cold-call script (club front desk or head pro)

> "Hi, could I speak to whoever runs tennis? … Hi [name], I'm [name] from 10IS, a free tennis app here in Maryland. I'll be quick. I run free 20-minute string clinics for club members: what string and tension do, and when to restring. Members set up their rackets in the app while they're there. Would that be useful for your members this [month]?"

| Objection | Answer |
|---|---|
| "We don't promote outside companies." | "Understood. The clinic is education, not a sales pitch: nothing's for sale, and the app is free. Could I send the outline so you can judge?" |
| "Our pro shop strings, we don't want to send members elsewhere." | "Then your pro shop should be the first shop on 10IS here. Your members' reminders would point at you. Can I set it up with whoever strings?" |
| "We already have CourtReserve / club software." | "This isn't club software. It's for the member's racket. It sits alongside it." |
| "Send me something." | Send the email above the same day, then call again in a week. |

---

## 5. Coaches

Coaches are asked about strings constantly and most don't enjoy the question. 10IS gives them an answer they can send.

**Who:** teaching pros at clubs, independent coaches (find them on club staff pages, Google "tennis lessons [town]", USTA and PTR/RSPA coach directories, and Instagram), high school coaches.

**The offer:**
- A free Club account for the coach (you can set any account's plan in /admin → Setup → member roles). Club includes the live AI technician chat, so the coach can test it.
- A one-line answer for students: "Run your racket through 10is.app and bring the setup to your stringer."
- An intro to the nearest 10IS stringer, or help inviting the stringer they already use.

**No pay-per-signup for coaches** at this stage. A coach who's paid to recommend 10IS must say so to students (FTC rules on endorsements), and it also muddies the honest-tool story. Free Club access is a material connection too, so ask coaches who post about 10IS to say "I got free access to 10IS" (see the index, legal section).

### Cold email to a coach

**Subject:** For when students ask "what strings should I use?"

> Hi [first name],
>
> I'm [name] from 10IS. Players run their racket through it and get a string and tension setup that suits their game, with the reasons, and a reminder when the strings are due. It's free, and the pick can't be bought by any brand.
>
> I'd love a coach's eye on it. I'll give you a free Club account (it includes a live AI racket technician) if you'll try it on three of your students' rackets and tell me where it's wrong.
>
> Interested?
>
> [Name], 10IS · Hevini Sporting · [postal address]
> *Reply "no" and I won't email again.*

**Follow-up (day 5):** "Hi [first name], here's what a setup looks like for a Pure Aero, 4.0 player with a sore elbow: [link to a real setup]. Want the free account?"

**When they say yes:** set the account to Club in /admin → Setup, then ask them two weeks later: "Has it been useful? Would you mention it to students?" Ask for a 2-line quote you can use, and tell them you'll note it came with free access.

---

## 6. Leagues, school and college teams

Teams restring in batches before each season, which makes them the easiest group to move all at once.

**Who:**
- **USTA league captains** in the home metro. Reach them through the local league coordinator of the USTA Mid-Atlantic section: ask the coordinator to forward a short note to captains, rather than collecting captains' emails yourself.
- **High school coaches.** Find them on school athletics pages. Maryland schools differ by county and league on whether tennis runs in fall or spring, so ask each athletic director for the season dates on the first call.
- **College and club teams.** Varsity teams usually have equipment deals, so start with club teams and community colleges. In the Annapolis area, also try the US Naval Academy's club and intramural tennis.

**The offer to a team:** "Before the season, I'll come to one practice and set up every player's racket in 10IS. Each player gets a string setup for their game and a reminder when their strings are due, and we'll connect the team's stringer so the team's restrings run through one queue."

**Cold email to a coach or captain. Subject:** "Team racket setup before [season]"

> Hi [first name],
>
> Before [season] starts, could I come to one practice and set up the team's rackets in 10IS? It's a free app: each player gets a string and tension setup for their game and a reminder when their strings are due. If your team uses one stringer, I'll put them on 10IS so restrings run through one queue with live status.
>
> 20 minutes, nothing to buy. Is there a practice in the next three weeks that would work?
>
> [Name], 10IS · Hevini Sporting · [postal address]

**School rules:** many high school players are under 18. Don't collect students' emails yourself. Let each player sign up on their own phone, and only when the coach has agreed. Don't run paid ads aimed at minors.

---

## 7. Hevini's list: the mass email

### Who's on it (checked in Shopify on 4 December 2026)

hevini.com has **938 contacts and no orders yet** (the shop is still behind a password). Almost all were **imported on 20 November 2026 and tagged `ambassador-applicant`**: people who applied to be Hevini ambassadors. Shopify marks them "subscribed (single opt-in)". A few have already unsubscribed, and a few are tagged `resend-exclude`.

So this isn't a list of buyers. It's a list of people who chose to put their hand up for Hevini, which is better for 10IS: these are the most likely early users and local ambassadors you have.

### Before sending: four checks

1. **What did the application form promise?** Open the ambassador form they filled in. If it said they'd get Hevini news or offers, or had a box to tick, you're on solid ground. If it said nothing about email, US law (CAN-SPAM) still lets you send a commercial email with a clear opt-out, but say in the first line why they're getting it. **Shopify doesn't record their country.** If the form had a box agreeing to marketing, email every subscribed contact. If it didn't, email only the applicants you can confirm are in the US (a US phone number or address on the application), because UK, EU and Canadian law require consent (see the index, legal section).
2. **Send from Shopify Email** (Shopify → Marketing). It only sends to "subscribed" contacts, adds the unsubscribe link and the postal address, and honours unsubscribes for you. Exclude the `resend-exclude` tag.
3. **Merge and deploy the perk branch first.** hevini.com can stay behind its password: the email below doesn't hand out a code, it says the member discount starts when the shop opens. (The postal address is already set in Railway, so 10IS's welcome email goes out.) If Shopify Email won't send while the store is locked, export only the **subscribed** contacts, minus `resend-exclude`, and send the same email as a Resend broadcast with its unsubscribe link and the postal address in the footer.
4. **Send in batches** of about 200 a day, and watch the unsubscribe and spam rate after the first batch. Pause if spam complaints go above 0.1% (Gmail's target; 0.3% is its hard limit).

### The email

**From:** Hevini · **Reply-to:** the Hevini contact inbox (the same address 10IS emails come from)
**Subject:** Your racket, set up properly
**Preview line:** You applied to be a Hevini ambassador. Here's the app we built for players like you.

> Hi [first name],
>
> You applied to be a Hevini ambassador, so you're one of the first to hear this: we built a tennis app, and it's free.
>
> **10IS** sets up the right string and tension for your racket and the way you play, reminds you when your strings are due, and shows the nearest stringers. Nothing to download: it runs in your phone's browser.
>
> **Pro and Club members will get $20 off every hevini.com order of $100 or more** from the day the Hevini shop opens, up to 12 orders a year, for as long as they're members. Join now and your code will be waiting.
>
> **[Set up my racket →]** 10is.app/setup?utm_source=hevini&utm_medium=email&utm_campaign=ambassadors-launch
>
> One promise, because we sell rackets too: **being a member never changes what 10IS recommends.** The string pick is made without knowing who sells what, nobody can pay for it, and Hevini doesn't sell strings. The rules are public at 10is.app/how-we-rank.
>
> Want to be a 10IS ambassador in your area? Reply and tell me your town.
>
> [Founder first name]
> Hevini Sporting
>
> *You're getting this because you applied to the Hevini ambassador programme. [Unsubscribe] · Hevini Sporting, [postal address]*

**When hevini.com opens,** send one short note to everyone who signed up: their codes are live (the $10 welcome code and the member code arrive by email automatically once the Shopify settings are in Railway). Don't resend the launch email.

**Follow-up (7 days later, only to people who opened but didn't sign up, max one):**
**Subject:** "What strings does your racket want?"

> Quick one: tell 10IS your racket and how you play, and it'll tell you the string, the tension and why, in about a minute. 10is.app/setup?utm_source=hevini&utm_medium=email&utm_campaign=ambassadors-followup

**Measure it:** visits by `utm_campaign` in Umami; signups in /admin → Customers on the send days; Shopify → Analytics → "Sales by discount" for `10IS-` codes; replies from people who want to be ambassadors.

---

## 8. Local tennis creators (influencers)

**Who:** tennis creators in the home metro with 1,000–50,000 followers (Instagram, TikTok, YouTube). Search "[town] tennis" and local club tags, and **start with the ambassador applicants who replied to the email above**.

**The offer (no cash at first):**
- Free Club for 12 months.
- Their own tagged link, e.g. `10is.app/setup?utm_source=ig&utm_medium=creator&utm_campaign=[their-name]`, so you can see what they bring.
- A feature in 10IS social posts.
- Later, for creators whose links bring 50+ activated players: a paid post at a flat fee. Never pay per signup at this stage (paid-per-signup creators drive junk signups).

**Rules you must give every creator in writing** (FTC Endorsement Guides):
- Say clearly in the post itself that they got free access or were paid: "#ad" or "I got free 10IS access", at the start, not hidden in hashtags.
- Say only what's true: no "the app picks the best string brand", no claims about Hevini discounts unless the perk is live.
- Never tell followers that a brand paid for a recommendation, because none can.

**DM script:**

> Hi [name], love your [specific post]. I make 10IS, a free app that sets up string and tension for your racket and reminds you when to restring. Would you try it on your own racket and tell me honestly what you think? I'll give you a year of Club free. If you post about it, just mention you got it free. No script.

---

## 9. In-app referrals: what exists and what to build

**Built and working today:**
- **Stringer → walk-in customer:** the walk-in link (stringer playbook). This is the main referral loop.
- **Player → their stringer:** a player can invite their stringer from the app. The text is written in the player's voice and sent from the player's phone, and the player is emailed when the stringer joins.
- **Shareable setup links** (Pro and Club only): a player can share their setup. Each share is a small ad for 10IS.

**Not built:** a player-to-player "invite a friend" link with a reward. Don't promise one. Recommended build, when the metro has 500+ activated players: a personal link per player that credits the referrer (stored on the new account), with a reward that's the same for everyone and doesn't depend on anything the friend says, e.g. "a month of Pro for you and your friend when they save their first racket". Benchmarks: in referral programmes, typically 1 in 5 participants makes a successful referral (GrowSurf).

---

## 10. Search: the pages we already have

10IS already server-renders and indexes (`/sitemap.xml`, about 250 pages):
- **City pages** (`/stringers/md/silver-spring`): "Tennis racket stringing in Silver Spring, MD: book a stringer". **A city page only exists where a real shop is**, so every stringer you sign in a new town creates a new search page.
- **Shop pages** (`/shops/name`).
- **146 racket pages** (`/rackets/...`) with specs and tension.
- **String pages and "best for" guides** (`/strings`, `/strings/best/...`).
- **Two calculators** (`/tools/string-tension`, `/tools/restring-frequency`).

**One hour a week:**
1. **Google Search Console** (free): add 10is.app, submit the sitemap, and each Monday look at the queries that bring visits. Write down any page that gets impressions but few clicks, and improve its title.
2. **Ask every club and stringer you sign to link to their page:** the club's "Stringing" page links to the city page; the stringer's Google Business Profile and Instagram link to their shop page. Local links from real clubs are the best search signal you can get.
3. **Answer, don't spam:** when someone asks "what tension for my [racket]?" on Reddit (r/10s) or a forum, answer properly, and link the racket page only if it genuinely answers it. Say you make 10IS.
4. **Fix the Liverpool page** (stringer playbook, section 2) so a wrong city page doesn't get indexed.

---

## 11. Social media (keep going, aim it better)

Social is what has worked, so don't stop. Two changes:
- **Point national content at things that work anywhere:** the AI setup, the calculators, racket pages. Those are useful whether or not there's a stringer near the viewer.
- **Every fourth post is local:** a shop that just joined, a club clinic, "Silver Spring players: your nearest stringer is on 10IS". Tag the shop and the club.
- **Tag every link** (`utm_source=instagram&utm_medium=social&utm_campaign=[post-topic]`) so the index's "where signups come from" table works.

---

## 12. Small paid tests

Paid ads only make sense once a player who arrives can book a stringer nearby, so **run them only in the home metro, only after 10 active shops**, and only as tests.

What a player is worth decides what you can pay (index, section 6): roughly **$3–5 in the first year for an average free player**, more if they book. So the test target is **under $4 per activated player**, which is hard. Benchmarks: Meta's sports and recreation clicks cost about $0.40–0.60 in 2025–26 (WordStream), and Google search clicks across all industries averaged about $5 in 2025.

| Test | Setup | Budget | Stop if |
|---|---|---|---|
| **Meta (Instagram/Facebook)** | 15-mile radius round each home base, adults 18+, interest "tennis". Video of the 60-second setup. Link to `/setup` with UTM tags. | $10/day for 14 days ($140) | Cost per activated player above $8 after $70 spent |
| **Google Search** | Keywords "racket stringing near me", "tennis restring [town]", in the home metro only. Link to the city page. | $10/day for 14 days ($140) | No bookings after $100 |
| **Local newsletter or club sponsorship** | One placement in a local tennis newsletter or tournament programme. | Up to $150 | Fewer than 20 tagged visits |

Write each test's result in the tracker. **Never run more than one paid test at a time**, so you know which one worked.

---

## 13. Weekly routine (players)

About 8 hours a week, alongside the stringer routine.

| When | What | Target |
|---|---|---|
| **Monday, 1 hour** | Search Console + /admin: signups by source (index, section 7), activation rate last week. Update the tracker. | Know last week's numbers |
| **Tuesday, 1 hour** | 10 emails to clubs and coaches; follow-ups due. | 10 sent |
| **Wednesday, 1 hour** | 10 calls to clubs (head pros) and team coaches. | 2 clinics booked a month |
| **Thursday evening, 2 hours** | One clinic or team visit. | 20 signups per clinic |
| **Friday, 1 hour** | Creator DMs (5), reply to ambassadors, one local social post. | 1 new creator a week |
| **Daily, 15 minutes** | Reply to every player email and every feedback note within a day. | Same-day replies |

---

## 14. Numbers to track (players)

| Number | Where | 90-day target |
|---|---|---|
| Signups, home metro | /admin → Markets (players by ZIP). Players only have a home area once they've set one or searched for a stringer, so this undercounts. | 400 |
| Signups by source | Index, section 7 | Every signup has a source |
| **Activation rate** (racket saved and reminders on ÷ signups) | /admin → Engagement | **50%** (200 players) |
| 30-day return rate | /admin → Investors → retention cohorts | 25%+ (app benchmark: about 7% of installs active on day 30 across all categories, per Adjust) |
| Bookings + claimed walk-ins | /admin → Engagement → booking funnel | 60 |
| Active players per active shop | /admin → Investors → liquidity | 25+ (40+ is the bar for a pocket that "works") |
| Paid players | /admin → Revenue | Track, don't chase |
| Clinic signups per clinic | Tracker | 20 |
| Unsubscribe and spam rate on the Hevini email | Shopify Email report | Under 0.1% spam |
