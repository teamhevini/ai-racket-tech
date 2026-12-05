# CAS: the 10IS customer acquisition set

*Hevini Sporting, December 2026. Written for one founder to run from Monday morning. Business words are explained in the [glossary](#13-glossary) at the end.*

CAS is three playbooks and this index:

| Playbook | Who it wins | What's in it |
|---|---|---|
| [1. Players](players.md) | Tennis players | Clubs, coaches, teams, the Hevini list email, local creators, search, referrals, paid tests |
| [2. Stringers](stringers.md) | Stringers and pro shops | The honest pitch, every objection answered, visits, emails, calls, what to do after a "no" |
| [3. String brands](brands.md) | Solinco, Babolat, Head, Luxilon/Wilson and others | Who to contact, emails, a one-page pitch, the proof needed before the first brand pays |
| [Outreach tracker](outreach-tracker.csv) | Everyone | One spreadsheet for every contact, all three sides |

This index covers what the playbooks share: the order to win the three sides, where to start, why retention counts, what a customer is worth, how to tell where signups come from, the tracker, the tennis year, the law, and the first 12 weeks.

**Three rules that override everything in CAS:**
1. **The AI's pick is never for sale.** Not to a brand, a shop or anyone else.
2. **Shops can't pay for position.** The stringer list is ordered by distance, nothing else.
3. **Hevini is never favoured.** It's labelled when it appears, and it can't buy the sponsored slot.

If a tactic needs one of these bent, drop the tactic.

---

## 1. Where things stand (4 December 2026)

What the playbooks build on, checked in the code, the live site and the Shopify store:
- **The product is live and US-only.** Addresses, ZIP codes and city pages only work for the US. The terms are governed by Maryland law.
- **Shops:** the live directory has four. *Wheaton Stringing* (Silver Spring, MD) and *Strings* (Carmel, IN) are independent stringers. *Vini Strings* (Severna Park, MD) uses Hevini's own email address. *The Stringing Room* is in Liverpool, England, but the app filed it as Liverpool, New York.
- **Growth so far** is almost all social media, so players are spread across the country, while shops are in Maryland and Indiana.
- **hevini.com is still behind a password, and stays that way for now.** CAS works around it: nothing sends players to a locked shop. It has 938 contacts and no orders. Almost all of the contacts are ambassador applicants imported on 20 November.
- **The Hevini member perk** ($20 off $100+ for Pro and Club, $10 off a first $50+ order for free sign-ups) is on the unmerged branch `claude/hevini-perk-d22ed5`. `main` still sends a percentage welcome code.

### Before you start: the fixes (updated 5 December 2026)

| # | Fix | Why | Who |
|---|---|---|---|
| 1 | **Label or hide "Vini Strings"** | An unlabelled shop run from Hevini's own inbox, in your home town, looks like Hevini favouring itself, the exact thing rule 3 forbids. A build in progress adds a "Run by the team behind 10IS" switch in /admin. If it's a real shop of yours, turn the label on and say so in every pitch near it; if it's a test, hide it. | Build in progress, then you flip the switch |
| 2 | **Hide the Liverpool listing** | A UK shop on a US city page (`/stringers/ny/liverpool`) is wrong and is being indexed by Google. The same build adds a "hide from listings" switch; hide it until 10IS supports the UK. | Same build, then you flip the switch |
| 3 | ~~Set `COMPANY_POSTAL_ADDRESS`~~ | **Done.** It's set in Railway and shows on 10is.app/contact and in email footers. | Done |
| 4 | **Merge the perk branch** (hevini.com can stay locked) | Members see "Coming soon" and codes wait in 10IS until the Shopify settings are added on the day the store opens (`docs/email-guide.md` Part 2). Until it's merged, `main`'s welcome email still hands out a percentage code for a shop that's locked, so merge this first. The Hevini list email no longer promises a code that works today. | PR being brought up to date |
| 5 | **Record where each signup came from** | The app can't tell you today (section 7). | PR #18, ready to merge |
| 6 | **List invited stringers in /admin** | Players' invites record which stringers they asked for, but the dashboard doesn't show them. They're your warmest stringer leads. | PR #18, ready to merge |

---

## 2. The order of attack: which side first, and how each brings the next

**Stringers first, then players, then brands.** Most of the marketplaces in Lenny Rachitsky's study (14 of 17) put their early effort into supply, the harder side to win, and the most common way was one-on-one direct sales (about 60% of them). For 10IS the supply side is stringers.

Why stringers first:
- **A stringer arrives with players attached.** Every walk-in link a stringer sends turns an existing customer into a 10IS player, at the best possible moment (the racket's just been strung) and from someone the player already trusts. One shop doing 5 restrings a week, with a third of customers tapping the link, brings in about 80 players a year at no cost. (The one-third is an assumption; measure it.)
- **A stringer makes the app useful where they are.** A player who opens 10IS and finds a bookable stringer nearby has a reason to keep it. A player 300 miles from the nearest shop gets a string pick and a reminder, and nowhere to book.
- **A stringer creates a search page.** City pages only exist where a real shop is, so each new town's first shop adds a page Google can send players to.
- **Brands buy what stringers record.** Installs, ratings and rebuys come from jobs stringers log.

**How the sides feed each other:**

```
 Stringer joins ──► sends walk-in links ──► players join with a racket and a reminder
      ▲                                              │
      │                                              ▼
 players invite their own stringer ◄── reminder fires: "Book a restring"
      │                                              │
      ▼                                              ▼
 more local stringers, more city pages      bookings, ratings, logged strings
                                                     │
                                                     ▼
                                   enough data to clear the 5-player minimum
                                                     │
                                                     ▼
                         brands pay for sample programmes and Insights
                                                     │
                                                     ▼
          free sample restrings for players + paid installs for stringers
                (both sides get a new reason to join and stay)
```

**Players' own role:** players do two things nobody else can. They **invite their stringer** (the strongest stringer pitch is a stringer's own customer asking), and they create the **local numbers** you quote to stringers ("14 people searched for a stringer near you last month"). So player marketing in the home metro isn't a separate project; it's part of the stringer pitch.

**Brands come last but start early.** Brand decisions take 2–3 months and budgets are set once a year, so start conversations now (no selling) and ask for money once the proof in the [brand playbook](brands.md#2-the-proof-a-brand-needs-and-how-many-players-and-stringers-that-takes) exists.

---

## 3. Start in one place: the home metro

**Don't spread across the country.** A player who opens the app and finds no stringer nearby gets half the product. OpenTable needed 50–100 restaurants concentrated in one city before diners came; Rover stayed in Seattle; Uber stayed in San Francisco for a year. The rule for 10IS is the same: **make one area work before you start another.**

**The home metro is the Maryland suburbs between Washington and Baltimore**, worked as two pockets:

| Pocket | Towns | Why |
|---|---|---|
| **1. Annapolis–Severna Park** (Anne Arundel County) | Severna Park, Annapolis, Arnold, Pasadena, Crofton | Where you are: you can visit shops and clubs in person. |
| **2. Montgomery County** | Silver Spring, Wheaton, Bethesda, Rockville, Kensington | Wheaton Stringing is already there and its city page is indexed. Dense, with many clubs and public courts. |

The two pockets are about 30 miles apart, which is 10IS's default stringer search radius, so players in between see shops from both.

**"Working" means:** in each pocket, **10 active shops and 40+ active players per active shop**, with bookings every week. When pocket 1 gets there, look at /admin → Markets for the next area where players already are (Baltimore and northern Virginia are the natural next steps).

**What about players elsewhere?** Keep social media running nationally: the string pick, reminders and calculators work anywhere. Help those players **invite their own stringer**. But don't spend outreach hours outside the home metro until it works. **The Carmel, Indiana stringer** is a bonus: serve them well, but don't build a second metro around one shop.

---

## 4. Retention is part of acquisition

A player who signs up and never comes back cost you effort and brought nothing: no booking, no data, no rating, no upgrade. **Count a player as acquired only once they're activated** (racket saved and reminders on), and judge every channel by its activated players, not its signups.

**Why 10IS can retain:** most apps have to invent a reason to bring people back. 10IS has one built in: **the strings wear out**, and the app knows when. The restring reminder is the return trip. Your job is to make sure every signup actually gets one:
1. **Racket saved** (without a racket there's no reminder).
2. **Last restring date logged** (without it the reminder is a guess).
3. **Reminders on, email allowed** (the email box at signup starts ticked; keep it that way and keep its wording honest).
4. **A stringer chosen** (so the reminder's button books someone).

The welcome series (days 2, 5 and 11) asks for exactly these steps, and the weekly string check only goes out when something's due. **Two things block them today:** the postal address isn't set (fix 3 in section 1), and players who unticked the box get no welcome emails.

**What good looks like.** Across all app categories only about 7% of people who install an app still use it on day 30 (Adjust). A good consumer subscription keeps about 40% of users after six months (Lenny Rachitsky's benchmarks). Because restrings happen every few months, 10IS's natural rhythm is **90 days**: track whether each month's signups are active again within 90 days in /admin → Investors → retention cohorts, and aim for 40%.

**Retention for stringers** means activation too: a shop that opens and never logs a job brings nothing. The [stringer playbook](stringers.md#12-after-they-sign-activation-in-the-first-14-days) has a 14-day plan for each new shop.

---

## 5. Competitors, and what we learned from them

| Who | What they do | What it means for 10IS |
|---|---|---|
| **String recommenders**: TennisCompanion's "string match" quiz, Tennis Warehouse University's string database and tools, Racketpedia's String Finder and TuneAI, small apps (String GOAT, String Master, RacketWise) | Free content or retailer funnels, or tiny solo apps with a handful of ratings. (We found no standalone product called "StringMatch".) | None ties the pick to a reminder and a local stringer. Lead with that. |
| **Player-to-stringer marketplaces**: Stringr (LA, now gone from the App Store), Stringbox (mail-in, $19 a job, no current presence), Direct Tennis (no update since March 2025), and the new Racket Ready, ServiceLine and StringIt | Pickup, mail-in or marketplace booking; all small or stalled | Logistics and thin local demand sink these. 10IS doesn't run pickup; it fills the queue of the stringer the player already drops off at. |
| **Shop software**: RacquetPass (200+ pro shops and clubs, priced by quote), CourtReserve's stringing module, STRUNG ($14.99–$34.99/month), String Maven | Job tracking for the shop | Don't compete on job tracking. Compete on the player link. Tell stringers to keep their tool if they like it. |
| **USRSA "Find a Stringer"** | A ZIP-code directory of certified stringers (the USRSA has roughly 5,000–7,000 members) | Where serious stringers already list themselves: a source of leads, not a rival. |

**What worked for other two-sided marketplaces, and the 10IS version:**
- **Direct, in-person sales to the supply side.** About 60% of the marketplaces Lenny studied did this; OpenTable's field team demoed at restaurants' host stands. → Stringer visits, with the shop opened on their phone before you leave.
- **Sign the respected ones first; the rest follow.** OpenTable signed the top 5–10 restaurants in each city first. → The busiest club stringer in each pocket first.
- **Give suppliers a tool that's useful even with no marketplace** (Thumbtack's listing tool; "come for the tool, stay for the network"). → The free queue and walk-in links work with zero 10IS players.
- **Don't charge for customers the business brings itself.** Fresha charges a fee only on clients its marketplace sends; returning clients are free. → 10IS takes no commission on any job.
- **A local organiser and local events.** Yelp's community managers ran small events every couple of weeks. → String clinics at clubs, run by you.
- **Don't list businesses as partners without their consent.** DoorDash listing restaurants without permission later brought complaints and lawsuits. → 10IS shows Google's listings of nearby stringers, but never says a stringer is "on 10IS" until they've joined.

---

## 6. What a customer is worth, and what to spend

Prices come from `docs/b2b-plan.md` on the perk branch. Retention and conversion are **assumptions to replace with your own numbers** after 90 days.

### What each customer is worth in their first year

| Customer | Worth | How it's worked out |
|---|---|---|
| **Free player** (average) | **About $3–5** | 5% become paying members at about $55 a year ($2.75), plus Hevini margin on member orders (about $0.80) and on welcome-code first orders (about $1). Being in the metro also strengthens the stringer and brand pitch, which isn't counted here. |
| **Paying member** | **About $70 a year** ($55 subscription + about $16 of Hevini margin) | Over an assumed two-year membership, about **$140**. |
| **Stringer (active shop)** | **About $350–500** | About a quarter of shops take Shop Pro at $39/month (about $117 a year per signed shop), plus the players they bring (about 80 a year at $3–5 each). |
| **String brand** | **$5,880 a year** on Insights; **$23,880 a year** on Partner, plus install margin | One brand on Partner is worth more than 300 paying members. |

### What you can afford to spend to win one

A simple rule: spend **no more than a third** of what a customer is worth (in business terms, keep "lifetime value to acquisition cost" at 3 to 1 or better).

| Customer | Most to spend winning one | What that means in practice |
|---|---|---|
| Free player | **$1–1.50** (up to $4 per *activated* player in a test) | Paid ads are marginal (player playbook, section 12). Free channels (stringers, clubs, coaches) do better. |
| Paying member | **About $40** | Don't buy upgrades with discounts; the perk is the reason to upgrade. |
| Stringer | **About $100–150 of your time** (the plan estimates $150 of field time per signed stringer) | Visits, but only in clusters in the home metro. |
| Brand | **Several weeks of your time** | Worth a 2–3 month sales cycle. |

**Your time is the real budget.** Count it at, say, $50 an hour. A 3-hour club clinic that brings 20 activated players costs $150, about $7.50 each. That's only worth it because those players are in the home metro and feed the stringer pitch. A cold email to a club takes 5 minutes; a stringer visit takes about 90 including travel.

**Cash budget for the first 90 days: about $600.** Two paid ad tests ($280), printed cards and leave-behinds ($100), one local newsletter or tournament sponsorship ($150), the Do Not Call registry (free for up to 5 area codes), and coffee for coaches.

---

## 7. Where each signup came from

**What the app tracks today:**

| Source | Tracked? | Where |
|---|---|---|
| Stringer walk-in links | **Yes.** Each walk-in job knows whether the customer claimed it. | Shop queue; bookings with source "walk-in" |
| Player invites to stringers | **Yes.** Each invite records opens and whether the stringer joined. | `stringer_invites` table (not yet in /admin) |
| Signups by home area and type | **Yes** | /admin → Customers, Markets |
| Hevini codes | **Yes** (once the perk is live) | Shopify → "Sales by discount" (`10IS-` codes) |
| Visits by link tag (UTM) | **Yes**, for visits | Umami and Google Analytics, both already on every page |
| **Which channel a signup came from** | **No.** The account doesn't store it, and signups aren't sent to Umami as an event. | Fix below |

**Link tags (UTMs)** are labels on the end of a link that tell analytics where a visit came from, e.g. `10is.app/setup?utm_source=club&utm_medium=newsletter&utm_campaign=severna-park-club`. Put them on every link you hand out:

| Channel | utm_source | utm_medium | utm_campaign |
|---|---|---|---|
| Club newsletter / card | `club` | `newsletter` or `card` | club name |
| Coach | `coach` | `referral` | coach name |
| Team | `team` | `visit` | team name |
| Hevini list | `hevini` | `email` | `ambassadors-launch` |
| Creator | `instagram` / `tiktok` | `creator` | creator name |
| Your social posts | `instagram` / `tiktok` | `social` | post topic |
| Paid tests | `meta` / `google` | `paid` | test name |
| Stringer counter card | `shop` | `card` | shop slug |

**The fix (#5 in section 1):** when someone lands with `utm_` tags, remember them in the browser for 30 days and save them on the account at signup (first source, first campaign). Then show "signups by source" and "activated by source" in /admin → Customers. It's a small change, and it makes every number in CAS trustworthy. **Until it's built:** compare each channel's tagged visits in Umami with the signups in /admin → Customers on the same days, and ask "Where did you hear about 10IS?" in your replies to new players.

---

## 8. The outreach tracker

One spreadsheet for all three sides: [`outreach-tracker.csv`](outreach-tracker.csv). Open it in Google Sheets or Excel, freeze the top row, and filter by `side` and `next_action_date`.

| Column | What goes in it |
|---|---|
| `id` | A running number |
| `side` | `stringer`, `club`, `coach`, `team`, `creator`, `brand` |
| `name`, `organisation`, `role`, `town`, `state` | Who they are |
| `contact_route` | `visit`, `email`, `phone`, `linkedin`, `dm`, `intro` |
| `business_email`, `business_phone` | Business contact details only, from their own website or listing |
| `where_found` | Where you found them (Google Maps, club site, invite, USRSA…). You need this if anyone asks. |
| `stage` | `to contact` → `contacted` → `talking` → `signed up` → `active` (or `not now`, `no`) |
| `last_touch_date`, `touches` | When, and how many times (stop at 4 for email) |
| `next_action`, `next_action_date` | The one next step and its date |
| `utm_campaign` | The tag you gave them, so you can see what they bring |
| `result` | Shop opened / clinic booked / players brought / meeting held |
| `reason_if_no` | Their words |
| `do_not_contact` | `yes` the moment they ask you to stop. Check it before every email or call. |
| `dnc_checked` | Date you checked a mobile number against the Do Not Call registry |
| `notes` | Anything else |

**Keep it alive in 15 minutes a day:** every evening, update the rows you touched and sort by `next_action_date`. Every Monday, count how many rows sit at each stage.

---

## 9. The tennis year

Outdoor tennis in Maryland runs roughly March to November, with indoor courts in winter. Searches for "tennis racket" rise from March and peak in July–September, and US tennis searches spike around the US Open in early September. USTA league seasons and school seasons vary by section, county and league: ask each league coordinator and athletic director for their dates.

| Months | What's happening | Where to put the hours |
|---|---|---|
| **December–February** (now) | Quiet season for most stringers; indoor play; budgets being set | **Sign stringers** (they have time to talk). Book spring clinics with clubs. Start brand conversations. |
| **March–May** | Courts reopen; spring leagues and school seasons start; strings left over winter are dead | **Player push:** clinics, team visits, the Hevini email, paid tests. Remind every shop to send walk-in links. |
| **June–August** | Peak play; summer camps; stringers busiest | Keep stringers activated (short calls, no visits at busy times). Creator posts. |
| **September–November** | US Open bump; fall leagues and school seasons; brands plan next year | Second player push; **brand pilot pitches** (stage B); sign more stringers before winter. |

**Restring frequency** shapes the whole year. The old rule of thumb is to restring as many times a year as you play each week, and Wilson itself says that's not often enough. Most players restring less, which is why the reminder creates jobs rather than just moving them between shops.

---

## 10. The law in plain English

*This is a plain-English summary for planning, not legal advice. Check anything you're unsure of with a lawyer before a big send. Sources are in section 14.*

**Where we operate:** the **United States**. The app only handles US addresses and ZIP codes, the terms are governed by **Maryland** law, and Hevini's Shopify store is set to the US. So US federal law and Maryland law apply to all outreach. **Don't do outreach to the UK, EU or Canada** until the app supports them. One UK stringer has already signed up, so the rules there are summarised below in case contact from there continues.

### Cold email (US): CAN-SPAM

CAN-SPAM covers **all commercial email, including business to business.** It doesn't require permission before the first email, but every commercial email must:
- have honest "From" and "Reply-to" details, and a subject line that matches the content;
- make clear it's an offer or advertisement (a one-to-one email that plainly offers something is fine; never disguise it as a reply to something they sent);
- include a **valid postal address** (a PO box or private mailbox is fine);
- give a **clear way to opt out**, keep it working for 30 days, and **honour opt-outs within 10 business days**, forever. Never sell or pass on an opted-out address.

Penalties are up to **$53,088 per email**. You're responsible even if a tool or agency sends it for you.

**Maryland's Commercial Electronic Mail Act** adds a ban on false or misleading commercial email (fake senders, misleading subject lines), with damages of at least $500 per email. Honest email is fine.

**Gmail and Yahoo's rules** for bulk senders: authenticated sending (hevini.com already has this through Resend), one-click unsubscribe on marketing email (10IS's emails already have it; Shopify Email adds it), and a spam-complaint rate **under 0.3%**, with under 0.1% as the target.

### Cold calls and texts (US)

| Rule | What it means for you |
|---|---|
| **Dial by hand, live voice** | A live call dialled by hand needs no prior consent, even to a mobile. **Never use an autodialler or a recorded message** for sales calls: under the federal TCPA and Maryland's *Stop the Spam Calls Act*, those need prior written consent. |
| **Hours** | Federal law allows 8am–9pm local time; **Maryland allows only 8am–8pm**. Use 8am–8pm everywhere. |
| **Frequency** | Maryland: **no more than 3 calls in 24 hours** to the same person about the same thing. |
| **Do Not Call** | The National Do Not Call Registry covers personal numbers (landlines and mobiles), not business lines. But many stringers use a personal mobile as their shop number, and courts disagree about those. **Check stringer and coach mobiles against the registry** (register free at telemarketing.donotcall.gov; the first 5 area codes are free) and keep your own do-not-call list. |
| **Caller ID** | Show a real number someone can call back during business hours. Never hide or fake it. |
| **Be truthful** | The FTC's Telemarketing Sales Rule mostly exempts calls to businesses, but since 2024 it still bans false or misleading statements on them. |
| **Texts** | Texts count as calls. **Don't send marketing texts** to anyone who hasn't agreed in writing. Text only when someone texts you first or asks you to. Honour "stop" and similar replies within 10 business days. |

Breaking the TCPA can cost $500–$1,500 per call or text in private lawsuits; Maryland adds penalties of up to $10,000 per violation.

### Emailing the Hevini list about 10IS

hevini.com's list is **938 ambassador applicants**, not buyers (section 1). Under CAN-SPAM you may email them about 10IS as long as the email follows every rule above. The safe way:
1. **Read the ambassador application form.** If it promised Hevini emails or had a box to tick, you're on solid ground. Either way, say in the first line why they're getting the email ("You applied to be a Hevini ambassador").
2. **Send through Shopify Email to "subscribed" contacts only.** It honours unsubscribes automatically and adds the address and unsubscribe link. Exclude anyone tagged `resend-exclude` and anyone who has unsubscribed.
3. **Anyone who may be outside the US** (the list doesn't record country): email them only if they ticked a box agreeing to marketing. UK, EU and Canadian law require consent, and an application form without one isn't enough.
4. **Send in batches** of about 200, and stop if spam complaints pass 0.1%.
5. **Keep it honest:** the email must not suggest membership changes the string pick, and the draft in the player playbook says plainly that it doesn't.

**Later, when hevini.com has real buyers:** only email those whose Shopify status is "subscribed". Never export "not subscribed" customers into another tool to email them; it goes against what they chose at checkout.

### Paying or rewarding coaches, creators and players

- **FTC Endorsement Guides:** anyone who gets money, free Club, a discount or any other reward for talking about 10IS must say so **in the post itself**, in plain words ("#ad", "I got free access to 10IS"). You must tell them to, and check that they do.
- **FTC reviews rule (2024):** no fake reviews, no rewards that depend on a review being positive, no hiding bad reviews, and staff or family reviews must be disclosed. 10IS's ratings only come from verified bookings, and the perk is never tied to a rating.
- **Referral texts:** if 10IS ever offers a referral reward, the invite must be sent by the player, one at a time, from their own phone (as the stringer invite already is), never by 10IS.

### If you ever reach outside the US

- **UK (PECR):** you may email **companies** without consent if you identify yourself and offer an opt-out, but **sole traders count as individuals** and need consent. Most stringers are sole traders. Screen phone numbers against the **TPS** and **CTPS** do-not-call lists before calling.
- **EU:** rules vary by country, and many require consent for business email to a named person. Don't cold email the EU.
- **Canada (CASL):** commercial email needs consent; an address someone published for their business only counts for messages about their business role.

### Privacy

Maryland's privacy law (MODPA, in force since October 2025) applies to companies handling the data of **35,000+ Maryland residents** a year. 10IS is well below that; watch the Maryland player count in /admin → Markets and get legal advice before it gets close. Until then: collect only business contact details for outreach, note where you found them, and delete a contact's details when they ask.

---

## 11. The first 12 weeks

About 18 hours a week of outreach in total: stringers 8, players 8, brands 2. Each playbook has its own weekly routine; this is how they fit together.

| Week | Focus | Done when |
|---|---|---|
| **0 (this week)** | Fixes 1–4 in section 1. Make the tracker. List every stringer within 30 miles of both pockets. Print cards and leave-behinds. | Tracker has 60+ stringers; Vini Strings and Liverpool sorted |
| **1–2** | **Stringers:** visit 12 in pocket 1, the busiest first. **Players:** email 20 clubs and coaches. **Brands:** find contacts at 8 brands. | 4 shops open, each has sent a walk-in link |
| **3–4** | **Stringers:** pocket 2 visits; follow-ups. **Players:** first 2 club clinics booked for March. **Brands:** first 4 stage A emails. | 8 shops open; 2 clinics booked |
| **5–6** | **Players:** the Hevini list email (if fixes 3–4 are done). **Stringers:** activation calls; calls to shops not yet visited. | 12 shops open; first ambassadors replying |
| **7–8** | **Players:** team visits before spring seasons; creator DMs. **Brands:** first stage A meetings. | 200 home-metro signups |
| **9–10** | **Players:** clinics; first paid test (only if 10 shops are active). **Stringers:** re-approach "not now" stringers whose customers have invited them. | 10 active shops |
| **11–12** | Review: which channel brought the most **activated** players per hour? Drop the worst one, double the best. | 400 signups, 200 activated, 15 active shops, 4 brand conversations held |

**Monday morning, every week:** open /admin (Markets, Engagement, Investors), open the tracker, write last week's numbers in one row, and pick this week's visits, emails and calls before 10am.

---

## 12. Numbers to watch (one row a week)

| Side | Number | Week 12 target |
|---|---|---|
| Players | Home-metro signups | 400 |
| Players | **Activated** (racket saved + reminders on) | 200 |
| Players | Active again within 90 days | 40% of each month's signups |
| Stringers | **Active shops** (a job in the last 30 days) | 15 |
| Marketplace | Active players per active shop | 25+ (40+ by month 6) |
| Marketplace | Bookings + claimed walk-ins (total by week 12) | 60 |
| Brands | Stage A conversations | 4 |
| Hevini | `10IS-` code orders | Track from the day the shop opens |
| Health | Spam-complaint rate on any send | Under 0.1% |

---

## 13. Glossary

- **Acquisition:** winning a new customer. In CAS, a player only counts once **activated**.
- **Activated:** a player who has saved a racket and switched reminders on; a shop that has logged a job.
- **Active shop:** a shop that logged at least one job in the last 30 days.
- **Atomic network:** the smallest group of players and stringers that works on its own (one pocket of the home metro). The term is Andrew Chen's.
- **CAC (customer acquisition cost):** what it costs, in money and your time, to win one customer.
- **Churn:** customers who stop paying or stop using the app.
- **Cold email / cold call:** contacting someone who hasn't contacted you first.
- **Conversion rate:** the share of people who take the next step, e.g. signups ÷ visits.
- **Design partner:** an early customer who pays a reduced price in return for helping shape the product.
- **Funnel:** the steps from first contact to paying customer, and how many people drop out at each step.
- **Liquidity:** enough players and stringers in one place that bookings actually happen.
- **LTV (lifetime value):** what a customer is worth over the whole time they stay.
- **Marketplace / two-sided:** a business connecting two groups (players and stringers) that each need the other.
- **Opt-in / opt-out:** agreeing to receive messages / asking to stop.
- **Retention:** the share of customers still using the app after a set time.
- **Supply / demand:** in 10IS, stringers are supply and players are demand.
- **UTM tag:** a label on a link that tells analytics where a visit came from.

---

## 14. Sources

Checked on 4 December 2026. Benchmarks from vendors' own reports are rough; treat them as such.

**Product and business:** the `main` branch of this repo (`shared/tiers.ts`, `server/nearby.ts`, `server/routes/shops.ts`, `shared/schema.ts`, `client/index.html`); `docs/b2b-plan.md` and `docs/email-guide.md` on `claude/hevini-perk-d22ed5`; `docs/command-centre.md`; the live sitemap at 10is.app/sitemap.xml; Hevini's Shopify store (contact counts and tags, read only).

**Competitors:** TennisCompanion string quiz (tenniscompanion.org/how-to-choose-tennis-strings); TWU tools (twu.tennis-warehouse.com/learning_center/tools.php); Racketpedia (racketpedia.com); String GOAT (apps.apple.com/us/app/id6444395925); Stringr (womenstennisblog.com, 2021; ausopen.com, 2023); Stringbox (tennis.com, 2017); Direct Tennis (apps.apple.com/us/app/direct-tennis/id1613818171); RacquetPass (sportsinteriors.com/racquetpass-partner-page); CourtReserve stringing (intercom.help/courtreserve); Racket Ready, ServiceLine, StringIt, STRUNG (App Store listings); USRSA Find a Stringer (racquettech.com/stringing/stringer_search.php).

**Marketplaces:** Lenny Rachitsky, "How to kickstart and scale a marketplace" (lennysnewsletter.com); NFX, "19 marketplace tactics for overcoming the chicken-or-egg problem" (nfx.com); OpenTable (inc.com; fortune.com, 2012; Harvard Digital Initiative); Thumbtack (nfx.com); Yelp community managers (cmxhub.com); DoorDash (techcrunch.com, 2013; foxbusiness.com on listing without permission); Fresha pricing (fresha.com/pricing); Andrew Chen, *The Cold Start Problem* (a16z.com).

**Benchmarks:** Instantly cold email benchmark 2026 and Belkins (vendor reports): reply rates of roughly 0.5–3.5% of emails, most replies within 3–5 touches; Gong (300M calls): 5.4% average connect rate; Adjust: about 7% of installs active on day 30; Lenny Rachitsky, "What is good retention"; GrowSurf referral benchmarks (vendor); WordStream Facebook ads benchmarks 2026 (via secondary sources); Search Engine Land on Google Ads costs, 2025; Klaviyo email benchmarks.

**Tennis:** USTA 2026 participation report: 27.3M US players in 2025, the sixth straight year of growth (usta.com; nbcsports.com, 18 Feb 2026); Wilson, "How often should I restring my tennis racket?" (wilson.com); USTA league calendars (usta.com).

**Brands:** Wilson–Luxilon distribution (sgbonline.com); Amer Sports 2025 annual report (sec.gov); Babolat String Academy (tennis.com); Solinco Prizm Project (solincosports.com); Head Penn category manager job ad (wearecollegetennis.com, June 2026); Tecnifibre (tennisindustrymag.com, Dec 2025); Diadem–PTR (ptrtennis.org); RSI sale to New South Publishing (usta.com); PTR/PPR conference 2027 (ptrtennis.org); Strava sponsored challenges (business.strava.com); Arccos and golf brands (pgatour.com, Aug 2023).

**Law:** FTC CAN-SPAM compliance guide (ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business); penalty amounts (16 CFR 1.98, ecfr.gov); FCC TCPA rules (47 CFR 64.1200 and 64.1601, ecfr.gov); FCC text-message order (federalregister.gov, 26 Jan 2024); FTC Do Not Call Q&A and 2027 registry fees (ftc.gov); Telemarketing Sales Rule 2024 amendment (federalregister.gov, 16 Apr 2024); Maryland Commercial Electronic Mail Act (Com. Law §14-3002); Maryland Stop the Spam Calls Act (mgaleg.maryland.gov, SB 90, 2023); MODPA (oag.maryland.gov); Gmail sender guidelines (support.google.com/a/answer/81126); Yahoo sender best practices (senders.yahooinc.com); Shopify customer email status (help.shopify.com); FTC Endorsement Guides 2023 and Consumer Reviews Rule (ftc.gov); ICO guide to PECR (ico.org.uk); CRTC CASL guidance (crtc.gc.ca).
