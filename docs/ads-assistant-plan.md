# Ads Assistant: the plan (nothing is built)

It drafts ads and reads results. You approve every dollar.

## What could go wrong

1. **It reacts to luck.** Ad guides say Meta needs about 50 results a week per ad set to learn. $140 buys far fewer
   sign-ups than that, so an agent changing bids every day would be chasing noise. Meta already sets the bids.
2. **It buys clicks that don't turn into players.** 10IS has no Meta tracking, so Meta can't see who signed up. We count
   sign-ups ourselves, from the link in the ad.
3. **It spends more than you meant.** The cap has to live in Meta, where the agent can't raise it.
4. **Meta restricts the account.** Some advertisers reported this after connecting AI tools. Nobody has confirmed a link.

## Before it starts

- [ ] At least 5 of the 18 players who got the reminders email have reminders on (check on Jan 11, 2027).
- [ ] The Watchman has run for two weeks without a false alarm.
- [ ] You have set an account spending limit in Meta Ads Manager yourself.

## Three stages

| Stage | It may | It may not | Move on when |
|---|---|---|---|
| **1. Drafts** | Write ads, captions and audiences in a file | Connect to Meta | You ran one $140 test yourself |
| **2. Reads** | Read results with Meta's read-only permission (`ads_read`) and report on Mondays | Create, edit, pause or start anything | Its numbers match Ads Manager four weeks in a row |
| **3. Prepares** | Create ads that stay paused until you start them | Start ads, change a budget, upload customer lists | Your decision, never automatic |

Pausing an ad that is wasting money is the first thing worth automating. Meta's own automated rules can do it without an
agent, so set that rule up in Ads Manager with the first test.

## What the first test measures

- **Cost:** $140 in total, fixed in Meta.
- **Link:** `https://10is.app/setup?utm_source=instagram&utm_medium=paid&utm_campaign=strings-test-1`
- **Pass:** at least 8 of 20 new sign-ups have a racket saved and reminders on.
- **Stop:** $70 spent and fewer than 3 sign-ups.

## Check again before building stage 2

Meta's connector was still in beta in December 2026 and not open to every account. The details here come from other
companies' guides, because Meta's own page wouldn't load. Read Meta's documentation first.
