# CAS 2 of 3: Stringers

*Part of CAS, the 10IS customer acquisition set. Start with the [index](README.md). December 2026.*

**The aim:** sign stringers in the home metro one at a time, in person where possible, and make sure every new shop sends its first walk-in link before you leave. Stringers are the side that matters most. Each one brings their existing customers into 10IS. Each one also creates a new search page, and becomes a place where brands can run sample programmes. They are also the most sceptical side, so this playbook is built around their objections.

**Target for the first 90 days:** 15 active shops in the home metro (an "active shop" has logged at least one job in the last 30 days), and 4 of them sending walk-in links every week.

---

## 1. What we can honestly promise a stringer

Everything below is true of the app on `main` today. If a sentence isn't on this list, don't say it.

| What they get | How it works in the app |
|---|---|
| **A free shop page with online booking** | `10is.app/shops/your-name`. Players book a restring in two taps. Google indexes the page (title "*Shop name*: tennis racket stringing in *City, ST*"). Free shops can take up to **20 app bookings a month** and **unlimited walk-ins**. |
| **Shown to nearby players at the moment they need a restring** | When a player's strings are due, 10IS sends a reminder. In the app, **"Book a restring"** opens a booking at the **last 10IS shop they used**. If their stringer isn't on 10IS, the app offers to invite that stringer, or to **"Book another stringer instead"**. |
| **Shown to every free player within 30 miles** | The "stringers near me" list mixes 10IS shops with every stringer Google knows about, **nearest first, and distance is the only order**. Free players see **every 10IS shop** within 30 miles, but only the **3 nearest** stringers that aren't on 10IS. (Paid players see everyone.) Joining is free, so this isn't paying for position: any stringer can join. |
| **Their own city page** | 10IS only builds a city page (`/stringers/md/silver-spring`) where a real shop exists. The first shop in a town *creates* that town's page, e.g. "Tennis racket stringing in Silver Spring, MD: book a stringer". |
| **A link for every walk-in** | Log a walk-in in the queue and 10IS writes the text for you: "Hi Sam, your Pure Aero is strung and ready. Add it to 10IS (free) and you'll get a reminder when the strings need changing, with one tap to book us again: [link] — *Shop name*". When the customer taps it, that job and their earlier walk-in jobs on the same racket move into their bag. **From then on, their reminder sends them back to this shop.** |
| **A queue built for one hand** | Job queue with machine mode. Players see live status (accepted, ready), so there are fewer "is it ready yet?" texts. |
| **Their own history for every customer racket** | Past string, tension and date for each racket they've strung. |
| **A weekly email about the shop's week** | Only sent when the shop was busy. |
| **No commission on jobs** | 10IS doesn't take payment for restrings and takes no cut. The player pays the shop as they do now. |
| **Integrity** | Nobody can pay to rank higher. The order is distance. The AI's string pick is never for sale. Brands see only totals (no figure under 5 players), never a customer list. Published at `10is.app/how-we-rank`. |
| **Shop Pro, if they want it: $39/month** | Unlimited app bookings; the racket's full string history from every stringer (with the player's consent); rebook prompts when customers' strings are due; paid brand sample installs (the stringer keeps 80% of the install fee); shop insights. No contract. **Pro doesn't move them up the list.** It gets a "Verified shop" badge, not position. |

**Things not to promise (not true yet):**
- **No paid sample programmes are running yet.** No brand has signed, and stringer payouts aren't built (fees are invoiced by hand). Say "when a brand runs a sample programme in your area, Pro shops can take paid installs". Never quote a monthly figure.
- **No native app.** 10IS works in the phone's browser and can be added to the home screen. Say "nothing to download", never "in the App Store".
- **No player volume claims** you can't show from `/admin`. Use the real local numbers (section 4), even if they're small.
- **Only US shops work properly.** The address form, ZIP lookup and city pages are US-only.

---

## 2. Before your first visit: three things to fix

1. **Disclose or remove "Vini Strings".** The public directory lists a shop called Vini Strings in Severna Park whose contact email is Hevini's own inbox. If you string rackets yourself, say so in every pitch near Annapolis ("I string too. My shop gets no special placement: the order is distance, and anyone can check the rules at /how-we-rank"). If it's a test shop, delete it: it creates a public page for a business that doesn't exist, and a rival stringer who finds it will assume the directory is rigged.
2. **Fix the Liverpool listing.** "The Stringing Room" has a UK phone number and a Liverpool street address, but the app filed it under Liverpool, **New York**, and built a public page for it at `/stringers/ny/liverpool`. Contact the owner, explain that 10IS is US-only for now, and either hide the listing or keep it off the city pages.
3. **Practise on your own phone.** Open a test shop, log a walk-in, send yourself the link, claim it, then book from the reminder. You'll demo this flow 50 times, so it has to take under 90 seconds.

---

## 3. Who to contact, and how to find them

Work the home metro only (see the index for why). Build a list of every stringer within 30 miles of each home base before you contact anyone.

| Source | How to use it | What you'll find |
|---|---|---|
| **10IS itself** | Run "stringers near me" from 10 ZIP codes across the metro. Every non-10IS result is a Google listing with a name and address. | The same list players see. |
| **Google Maps** | Search "racquet stringing", "tennis stringing", "tennis pro shop" and "racket restring" around each ZIP. Note the review count and whether it's a home business. | Home stringers, pro shops, sporting goods stores. |
| **/admin → Markets** | "Players but no shop yet" ranks ZIP codes where players exist and no shop has joined. **Call those areas first.** | Where 10IS demand already is. |
| **Player invites** | When a player invites their stringer from the app, 10IS records the stringer's name and address. *The dashboard doesn't list these yet* (index, section 1, fix 6). Until it does, ask for a one-off export of the `stringer_invites` table. | Stringers whose own customers asked for them. Your warmest leads. |
| **Clubs and parks** | Every club's pro shop, and every public tennis centre front desk: "Who strings for your members?" | Club stringers, often unlisted. |
| **Coaches** | Ask every coach you meet who strings for their students. | The stringers coaches trust. |
| **High school and college coaches** | "Who strings for your team?" | Stringers with steady seasonal volume. |
| **USRSA** | The US Racquet Stringers Association runs a public "Find a Stringer" directory. | Certified stringers, including Master Racquet Technicians (MRTs, the USRSA's top grade), who take the craft seriously and want to be found. |
| **Facebook groups, Nextdoor, Instagram** | Search "[town] tennis", "restring". | Home stringers who advertise by word of mouth. |

Put every stringer in the outreach tracker (index, section 8) with their source, before you contact anyone.

**Order of contact:** (1) stringers players have invited, (2) stringers in "players but no shop yet" ZIPs, (3) club and pro-shop stringers, (4) home stringers with good Google reviews, (5) big-box stores last (decisions are made elsewhere).

---

## 4. Local proof: the numbers to bring

A stringer will believe local numbers they can check far more than any national claim. Before each visit, pull these from `/admin` (all are totals, never names):

- **Players in their area:** /admin → Markets → their ZIP and the neighbouring ZIPs.
- **Stringer searches in their area last month:** Markets shows stringer searches by ZIP. "In the last 30 days, 14 people searched 10IS for a stringer in your ZIP code and the ones next to it" is the strongest line you have. Only say it if it's true.
- **Invites:** "Two of your customers have already invited you" (if they have).
- **Their Google position:** search "racket stringing near me" from their ZIP on your own phone, logged out, and screenshot where they appear. If they're not in the top 3 Google results, section 5 matters even more to them.

If the numbers are small, say so: "Right now it's 40 players in Anne Arundel County. I'm here because I want you set up before the spring rush, not after."

---

## 5. Taking apart "players already find me on Google and have my number"

This is the objection you'll hear most. Don't argue. Agree with what's true, then show the three moments Google doesn't cover.

**What's true:** your regulars have your number, and some new players find you on Maps. 10IS doesn't replace either.

**What Google can't do:**

1. **It only works when the player remembers to search.** Most players restring far less often than they should. The usual rule of thumb is to restring as many times a year as you play each week, and most recreational players don't come close. Nobody searches for a stringer until the strings snap or feel dead. 10IS works out when each racket is due from hours played and string type, and **sends the reminder, with one tap to book the shop that strung it last: you**. That's a restring that wouldn't have happened yet, not one taken from someone else.
2. **Your number doesn't bring them back. A reminder does.** A customer with your number still has to remember. A walk-in who taps your link gets **"Book a restring" pointing at you** every time their strings are due. That's the regular you keep.
3. **Being a phone number puts you in a list of three; being on 10IS puts you in the list.** In 10IS's "stringers near me", a free player sees every 10IS shop within 30 miles, but only the 3 nearest stringers that aren't on 10IS. If three other stringers are closer to a player than you, you drop off that free player's list of outside stringers. On 10IS you stay listed in distance order, whatever anyone else does.

**Then the risk of saying no:** when a player whose stringer isn't on 10IS taps "Book a restring", the app asks them to invite their stringer, **or to book another stringer instead.** A stringer who's on 10IS gets that booking.

**Say it like this:**

> "You're right, your regulars have your number and that's not going anywhere. 10IS isn't for the people who already remember to call you. It's for the moment their strings are due and they *haven't* noticed yet. The app nudges them, and one tap books you again. And for the ones who don't know you yet: when someone near you opens the stringer list, every 10IS shop within 30 miles is on it, nearest first. It's free, it's distance only, and nobody can pay to jump you. Can I set it up with you now? It takes ten minutes."

---

## 6. Every other objection, with an answer

| They say | You say |
|---|---|
| **"I'm already too busy."** | "Then don't use the bookings: use the queue. Log walk-ins, players see when it's ready, and you get fewer 'is it ready?' texts. You can switch app bookings off any time." *(Shops can stop accepting bookings in Settings.)* |
| **"I'm not techy / I don't want another app."** | "There's nothing to download. It's a web page on your phone. I'll set it up with you right now, on your phone, in ten minutes." *(Then do it.)* |
| **"What's the catch? What does it cost?"** | "The shop is free for good: 20 app bookings a month and unlimited walk-ins. No commission, ever; we don't touch the payment. If you want unlimited bookings and the rest, Shop Pro is $39 a month and cancels any time. Most shops never need it." |
| **"You'll send my customers to someone else."** | "The opposite. The walk-in link writes your customer's racket into their bag, and their reminder sends them back to *you*. The only time a player's offered another stringer is when theirs isn't on 10IS." |
| **"Who's behind this? Are you a shop?"** | "I'm [name], from Hevini Sporting in Maryland. We make tennis clothing and sell rackets at hevini.com. We don't sell strings. [If true: I string too, and my shop gets no special placement.] The rules are public at 10is.app/how-we-rank." |
| **"Do brands pay you to push their strings?"** | "No. The AI's pick is made and saved before any brand code runs, and there's a test that fails if that ever changes. Brands can buy one labelled 'Sponsored' slot *after* the pick, only if the string passes the same safety checks, and paying players never see it." |
| **"What happens to my customers' data?"** | "Your customers are yours. Brands see totals only, never names, and no figure under 5 players. We don't sell lists." |
| **"I already use [RacquetPass / String Maven / a notebook]."** | "Keep it. 10IS isn't trying to be your job tracker. It's the player side: the reminder in your customer's pocket that sends them back to you. Log the walk-in, send the link, and that's the whole job." |
| **"I only string for my club / my team."** | "Perfect: the walk-in link works for every one of them, and you can keep app bookings off." |
| **"I don't want my address online."** | "Leave the street off. It's optional; players see your town, and you tell them where to drop off when they book." |
| **"I don't want my prices online."** | Shops set their labour price when they open. Say: "Players like to know before they drop off, but it's your number. Put your usual price." |
| **"I'll think about it." / "Call me in spring."** | "Sure. Can I leave this card and send you a 60-second video of how the walk-in link works? I'll check back on [date]." Then log the date in the tracker. |
| **"Your app doesn't have any players."** | "Fair. Here's what's true today: [real number] players in this county, [N] stringer searches near you last month. That's why I'm signing shops now: every walk-in you send a link to is a player we didn't have." |
| **"No."** | See section 11. |

---

## 7. The in-person visit (the main way to sign a stringer)

Field visits are the most expensive tactic you have (the plan estimates about $150 of time per signed stringer), and the one that works best for small, sceptical businesses. Do them in the home metro only, in clusters of 3–4 shops per trip.

**When:** weekday mid-morning or early afternoon. Avoid Saturday mornings and the hour after school ends (team rackets come in).

**Bring:** your phone with a test shop logged in, a printed one-page leave-behind (below), a few generic 10IS counter cards (the shop's own QR card comes after signup, section 12), and the local numbers from section 4.

**The 10-minute visit:**
1. **Open (30 seconds):** "Hi, I'm [name]. I run 10IS, a free tennis app made here in Maryland that tracks players' rackets and reminds them when their strings are due. I'm not selling anything today; I'm signing up the stringers in [town] so players here get sent to someone local. Have you got five minutes?"
2. **Ask before you tell:** "How do most of your customers find you? How often do your regulars come back? Do people ever wait too long between restrings?"
3. **Show, on your phone (90 seconds):** the reminder → "Book a restring" → the booking. Then log a walk-in and show the text it writes.
4. **Handle the Google objection** (section 5) if it comes up. It usually does.
5. **Set it up on *their* phone, now.** `10is.app/shop/new`. Name, ZIP, labour price, turnaround. The street address is optional, so a home stringer can leave it off and give it to customers when they book. Don't leave this for later; most "I'll do it tonight" never happens.
6. **Send the first walk-in link together.** Pick a racket on their bench, log it as a walk-in, and send the link to that customer while you're standing there (from the stringer's phone, to a customer who gave them their number for this job). **A shop that has sent one link is far more likely to send the next.**
7. **Close:** "I'll check in Friday to see if they tapped it." Put Friday in the tracker.

**Leave-behind (one page, print on card):**

> **10IS for stringers: free.**
> - Your own booking page that Google indexes, and a city page for your town.
> - Every walk-in gets a link: their racket goes in their bag, and their restring reminder sends them back to you.
> - Listed for every free 10IS player within 30 miles. Nearest first. Nobody can pay to move up.
> - No commission. No contract. Nothing to download.
> - Shop Pro ($39/mo, optional): unlimited bookings, rebook prompts, insights.
> Set up in 10 minutes: **10is.app/business** · [your name, phone, email]

---

## 8. Cold email (for shops you can't visit this week)

Send from your own name, from the Hevini inbox, one at a time, not a bulk tool. Every one includes Hevini Sporting's postal address and an opt-out line (CAN-SPAM; see the [legal section](README.md#10-the-law-in-plain-english)). Keep a "do not contact" column in the tracker and check it before every send.

**Email 1 (day 0). Subject: "Stringers in [town]"**

> Hi [first name],
>
> I'm [name] from 10IS, a free tennis app that reminds players when their strings are due and sends them to a local stringer. I'm setting up the stringers in [town] first.
>
> One thing I think you'll like: when you finish a walk-in's racket, 10IS writes a text for you to send them. If they tap it, their racket goes into the app, and when the strings are due their reminder sends them back to you, with one tap to book.
>
> It's free (20 app bookings a month, unlimited walk-ins), no commission, nothing to download, and nobody can pay to rank above you. The list is nearest first.
>
> Could I show you in 10 minutes this week, at your shop or by phone?
>
> [Name]
> 10IS · Hevini Sporting · [postal address]
> *Not interested? Reply "no" and I won't email again.*

**Email 2 (day 3). Same thread. Subject: "Re: Stringers in [town]"**

> Hi [first name], one number from [county]: [N] players searched 10IS for a stringer near [town] last month. The shops on 10IS show up on every free player's list within 30 miles; outside stringers only show if they're one of the closest 3.
>
> It takes 10 minutes to open a shop: 10is.app/business. Or reply and I'll set it up with you.

*(Only send the number if it's real. If it's small, swap in: "I'm signing shops in [town] before spring, so the first ones get the city page.")*

**Email 3 (day 8). Subject: "60 seconds"**

> Hi [first name], here's a 60-second video of the walk-in link on a real phone: [link]. If it's not for you, no problem. Just reply "no" and I'll stop.

**Email 4 (day 21, the break-up). Subject: "Closing the loop"**

> Hi [first name], I'll stop here. If players near you start inviting you through the app, I'll let you know. That's usually when it clicks. Good luck with the season.

Then stop. Four touches is the limit; most replies to cold email come in the first three.

---

## 9. Cold-call script

Phone calls are for shops with a listed business number. **Dial by hand**, never with an autodialler or recorded message, between **8am and 8pm their local time** (Maryland's limit is stricter than the federal 9pm), no more than **3 calls in 24 hours**, and caller ID on. Many home stringers use a personal mobile as their business line, so check the number against the National Do Not Call Registry (the first 5 area codes are free) and keep your own do-not-call list. **Never send marketing texts to a stringer who hasn't said in writing that you can.** (See the legal section in the index.)

**The call (under 3 minutes):**

> **You:** Hi, is this [shop]? I'm [name] from 10IS, a free tennis app in [area]. Is this a bad time? I need two minutes.
>
> *(If bad time: "When's better?" Note it. Hang up.)*
>
> **You:** Quick question first: when someone's finished with a restring, how do they usually remember to come back to you?
>
> **Them:** *(Usually: "They just call me" / "When it breaks.")*
>
> **You:** That's what I hear from most stringers. 10IS reminds players when their strings are due, based on how much they play, and the reminder sends them back to the shop that strung their racket last, with one tap to book. For your walk-ins, you send them a link the app writes for you, and from then on the reminder points at you. It's free, no commission, nothing to download, and nobody can pay to rank above you.
>
> Could I come by for ten minutes this week and set it up with you? Or I can send you the link now.
>
> **If yes:** book the visit, or send `10is.app/business` by email (not text, unless they ask for a text).
>
> **If an objection:** use section 5 or 6. One objection, one answer, then ask again. If it's still no, go to section 11.

**Voicemail (leave only one):**

> Hi, this is [name] from 10IS, a free tennis app in [area]. I'm setting up the local stringers so players here get reminded and sent to someone nearby. No cost, no commission. I'll email you the details. My number is [number]. Thanks.

---

## 10. Get clubs and coaches to recommend stringers

A stringer trusts a coach or club manager more than they trust you. Use that in both directions:

- **Ask the club to name its stringer on 10IS.** When you sign a club (see the [player playbook](players.md)), ask: "Who strings for your members?" Then call the stringer: "[Club] is telling its members about 10IS, and they asked who strings for them. I'd like to make sure you're the one members see."
- **Ask coaches to send their stringer the invite.** A coach with a free 10IS account can invite their stringer from the app. The stringer gets a link from someone they know ("Hi Ana, it's Coach Mike. I track my students' rackets in 10IS…"), and the coach gets an email when the stringer joins.
- **Team restrings.** High school and college teams restring in batches before the season. Offer the team's stringer a simple pitch: "Log the team as walk-ins and send each player a link. Next season, their reminders come to you."

---

## 11. When a stringer says no

A "no" today is a "not yet". Treat it like this:

1. **Ask why, once:** "Can I ask what's the main reason? It helps me fix the app." Write the answer in the tracker. If five stringers give the same reason, it's a product problem, not a pitch problem.
2. **Leave something behind:** the one-page card. No pressure.
3. **Let their customers ask for you.** Every player who tries to book a stringer who isn't on 10IS is asked to invite them. That invite comes from the stringer's own customer, in the customer's words, from the customer's phone. 10IS never contacts the stringer itself. Three invites from three real customers do more than three more visits from you.
4. **Re-approach on a trigger, not a timer:** when (a) a customer invites them, (b) another shop within 5 miles joins, or (c) the season turns (late February, early August). Even then, wait at least 60 days after the "no".
5. **Never:** list them as "on 10IS", use their name or photos in marketing, or keep calling after they've asked you to stop. Add them to the do-not-contact column the same day they ask.

---

## 12. After they sign: activation in the first 14 days

A shop that signs but never logs a job is not a customer. Track these four steps for each new shop:

| Day | Step | What you do |
|---|---|---|
| 0 | Shop opened, first walk-in link sent | Do it together during the visit. |
| 2 | 10IS sends "share your booking link" | Automatic (stringer welcome series, if they ticked the email box). Check it went in /admin → Email. |
| 5 | Third walk-in logged | Call: "How's the queue? Any customer tapped the link?" Fix any problem live. |
| 7 | Booking link on Google and Instagram | Help them paste `10is.app/shops/their-name` into their Google Business Profile as the booking link and their Instagram bio. |
| 14 | First claimed walk-in | Look at their queue together: a claimed walk-in shows as linked to the customer. That's the moment the stringer believes it. |
| 30 | Review | Active? If not, one call to ask why. |

**Counter card:** once the shop is live, give them the printed card with a QR code to their own shop page: "Book your next restring here. You'll get a reminder when your strings are due." It sits by the till and works on every customer who walks in.

---

## 13. Shop Pro: when to bring it up

Never on the first visit. Mention it when one of these happens:
- The shop reaches **15 app bookings in a month** (free shops stop at 20).
- The shop asks for **rebook prompts** ("Can it remind *me* who's due?").
- A **brand sample programme** starts in the metro (Pro shops can take paid installs).

The plan's maths: Pro at $39 is about one or two extra restrings a month at $20–$40 labour. Never discount Pro to get a first signup; offer more help instead.

---

## 14. Weekly routine (stringers)

About 8 hours a week in the first 90 days.

| When | What | Target |
|---|---|---|
| **Monday, 1 hour** | Pull /admin → Markets: new players by ZIP, stringer searches, "players but no shop yet". Update the tracker. Pick this week's 6–8 visits and 10 emails. | List ready by 10am |
| **Tuesday, 3 hours** | Visit cluster 1 (3–4 shops). | 1 signup |
| **Wednesday, 1 hour** | Send 10 first emails; send the day-3 and day-8 follow-ups that are due. | 10 sent |
| **Thursday, 2 hours** | Visit cluster 2, or 15 calls if weather or schedule stops visits. | 1 signup |
| **Friday, 1 hour** | Activation calls to every shop signed in the last 14 days. Fix whatever's stuck. Write next week's trigger list (section 11). | Every new shop has sent a link |

---

## 15. Numbers to track (stringers)

| Number | Where it comes from | Target, first 90 days |
|---|---|---|
| Stringers in the metro list | Tracker | Every one within 30 miles |
| Contacted | Tracker | Every stringer on the list (expect 60–100) |
| Conversations (visit or call that got past hello) | Tracker | 35 |
| Shops opened | /admin → Customers (account type "stringer or shop") | 20 |
| **Active shops** (a job in the last 30 days, walk-ins included) | Each shop's timeline in /admin → Customers. (Investors → "shop utilisation" counts app bookings only, so it will read lower.) | **15** |
| Walk-in links claimed | Shop queue (claimed walk-ins), and the shop's customers page | 60 players |
| App bookings | /admin → Engagement → booking funnel | Growing every month |
| Fill rate (bookings accepted ÷ decided) | /admin → Investors → liquidity | Over 90% |
| Shop Pro | /admin → Revenue | Don't chase it before day 90 |
| Reasons for "no" | Tracker | Review monthly |

**What these mean:** "Conversation rate" is conversations ÷ contacted. "Signup rate" is shops opened ÷ conversations. If signups are fine but active shops are low, the problem is activation (section 12), not selling.
