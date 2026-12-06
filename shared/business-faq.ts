import { K_ANONYMITY, SAMPLE_PLATFORM_FEE_PCT } from "./tiers";

const stringerShare = 100 - SAMPLE_PLATFORM_FEE_PCT;

/**
 * The FAQ on /business. Shared so the visible page and its FAQPage structured data are identical.
 * `id` is the translation key (pricing.json `biz.faqItems.<id>`); the English here is the source,
 * so English readers see exactly what the structured data says.
 */
export const BUSINESS_FAQ_ITEMS: ReadonlyArray<{ id: string; q: string; a: string }> = [
  {
    id: "aiPick",
    q: "Can I pay to be the AI's recommendation?",
    a: "No. The recommendation is generated before any commercial data is looked at and is stored before the sponsored slot is even requested. No plan, budget or partnership changes it.",
  },
  {
    id: "rank",
    q: "Do Shop Pro shops rank higher in the directory?",
    a: "No. The directory is ordered without regard to plan. Shop Pro buys tools — unlimited bookings, history, insights — not position. Pro shops carry a “Verified shop” badge, but it never changes the order.",
  },
  {
    id: "sponsored",
    q: "When does a sponsored placement show?",
    a: "Only when the string passes the same fit and safety checks as the player's own setup and scores 70 or more out of 100 for that player. One per setup at most, always after the recommendation and its alternatives, always labelled “Sponsored”. Paying players never see one.",
  },
  {
    id: "data",
    q: "What data do brands see?",
    a: `Aggregates only. Insights are built from hashed identifiers and never show a group with fewer than ${K_ANONYMITY} distinct players. We never sell personal data or hand over player lists.`,
  },
  {
    id: "samples",
    q: "How do sample programmes work?",
    a: `A brand funds a number of free restrings with its string at partner shops. Players claim one from the shop's page; the brand pays the install fee, and the stringer keeps ${stringerShare}% of it. Every sample is labelled as brand-funded, and ratings from sampled players are marked as such.`,
  },
  {
    id: "app",
    q: "Do my customers need to download an app?",
    a: "No. 10IS works in any phone browser, and players can add it to their home screen in one tap. Your booking page is a normal link you can share by text, on Instagram or on your Google profile, and it shows up in search.",
  },
  {
    id: "contract",
    q: "Is there a contract?",
    a: "No. Paid plans are monthly and cancel any time from your console. Sponsored budgets have a monthly cap you set, and you only pay for clicks on placements we actually showed.",
  },
];

export const BUSINESS_FAQ: Array<{ q: string; a: string }> = BUSINESS_FAQ_ITEMS.map(({ q, a }) => ({ q, a }));
