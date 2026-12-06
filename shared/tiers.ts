import type { UserTier } from "./schema";

/** Free accounts can keep this many rackets in their bag. */
export const FREE_RACKET_LIMIT = 3;
/** Free accounts see this many history entries per racket; paid plans see everything. */
export const FREE_HISTORY_LIMIT = 3;
/** Free accounts see this many stringer search results. */
export const FREE_STRINGER_RESULTS = 3;
/** Free accounts can browse this many catalog rackets per brand. */
export const FREE_CATALOG_PER_BRAND = 3;

export interface Entitlements {
  tier: UserTier;
  isPaid: boolean;
  isClub: boolean;
  unlimitedRackets: boolean;
  fullHistory: boolean;
  allStringers: boolean;
  fullCatalog: boolean;
  share: boolean;
  chat: boolean;
  emailReminders: boolean;
  /** Paid players never see sponsored placements. */
  adFree: boolean;
}

export function entitlementsFor(tier: UserTier, isAdmin = false): Entitlements {
  const isPaid = isAdmin || tier === "pro" || tier === "club";
  const isClub = isAdmin || tier === "club";
  return {
    tier,
    isPaid,
    isClub,
    unlimitedRackets: isPaid,
    fullHistory: isPaid,
    allStringers: isPaid,
    fullCatalog: isPaid,
    share: isPaid,
    chat: isClub,
    emailReminders: true,
    adFree: isPaid,
  };
}

// ─── Hevini member perk (rules in shared/perk.ts) ───────────────────────────
// Lives here, not in perk.ts, so the plan features below can use it without an import cycle.
export const HEVINI_PERK = {
  shopName: "hevini.com",
  member: {
    /** Dollars off each qualifying order. */
    amount: 20,
    /** Minimum order (dollars, before tax and shipping). */
    minOrder: 100,
    /** Shopify "usage limit" on each code: caps a leaked code at 12 orders, ever. */
    usesPerCode: 12,
    /** A member's code is replaced with a fresh one after this long, so 12 uses means 12 a year. */
    codeLifeDays: 365,
  },
  welcome: {
    amount: 10,
    minOrder: 50,
  },
} as const;

export const MEMBER_PERK_SHORT = `$${HEVINI_PERK.member.amount} off every ${HEVINI_PERK.shopName} order of $${HEVINI_PERK.member.minOrder}+`;
export const MEMBER_PERK_LINE = `$${HEVINI_PERK.member.amount} off every Hevini order of $${HEVINI_PERK.member.minOrder} or more, for as long as you're a member`;
export const WELCOME_PERK_SHORT = `$${HEVINI_PERK.welcome.amount} off your first ${HEVINI_PERK.shopName} order of $${HEVINI_PERK.welcome.minOrder}+`;

export type BillingInterval = "month" | "year";

/**
 * Player plans. Priced against sports-app benchmarks (Strava $11.99/mo · $79.99/yr,
 * SwingVision ~$14.99/mo · ~$149.99/yr, Arccos $199.99/yr): 10IS sits below
 * video-AI tools and alongside training apps. Annual is the default and saves ~40%.
 * Early $4.99 one-time Pro buyers keep Pro for good (no subscription id, never expires).
 */
export const PLANS = {
  pro: {
    name: "Pro",
    price: "$6.99",
    cadence: "per month",
    amountCents: 699,
    annualPrice: "$49",
    annualCents: 4900,
    features: [
      MEMBER_PERK_SHORT,
      "Unlimited rackets in your bag",
      "Full restring history for every racket",
      "Every stringer near you",
      "The full racket catalog",
      "Shareable setup links",
      "No sponsored placements",
    ],
  },
  club: {
    name: "Club",
    price: "$12.99",
    cadence: "per month",
    amountCents: 1299,
    annualPrice: "$99",
    annualCents: 9900,
    features: ["Everything in Pro", MEMBER_PERK_SHORT, "Live AI racket technician chat", "No sponsored placements", "Priority support"],
  },
} as const;

/** Monthly payments a plan needs before the member perk switches on (it must have paid at least one discount's worth). */
export const perkPaymentsNeeded = (plan: "pro" | "club") => Math.ceil((HEVINI_PERK.member.amount * 100) / PLANS[plan].amountCents);
const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);
export const MEMBER_UNLOCK_NOTE = `Yearly, Lifetime and founder members get it from day one. Monthly plans unlock it once they've paid $${HEVINI_PERK.member.amount}: your ${ordinal(perkPaymentsNeeded("pro"))} month of Pro, or ${ordinal(perkPaymentsNeeded("club"))} of Club.`;

/** Founder lifetime Pro: about 3x the annual price, one payment. Includes the Hevini member perk for good. */
export const LIFETIME = { name: "Pro Lifetime", price: "$149", amountCents: 14900 } as const;

/**
 * Lifetime is sold through January 31, 2027, US Pacific time: sales stop at midnight
 * Pacific going into February 1 (08:00 UTC). People who already bought keep it.
 */
export const LIFETIME_SALES_END = "2027-02-01T08:00:00Z";
export const lifetimeOnSale = (now: Date = new Date()) => now.getTime() < Date.parse(LIFETIME_SALES_END);

export function planPrice(plan: "pro" | "club", interval: BillingInterval) {
  const p = PLANS[plan];
  return interval === "year" ? { label: p.annualPrice, cents: p.annualCents, cadence: "per year" } : { label: p.price, cents: p.amountCents, cadence: "per month" };
}

// ─── 10IS for Business ──────────────────────────────────────────────────────

/** Bookings a free shop can take through 10IS per calendar month (walk-ins are unlimited). */
export const FREE_SHOP_MONTHLY_BOOKINGS = 20;
/** Insights never show a group with fewer distinct players than this. */
export const K_ANONYMITY = 5;
/** 10IS keeps this share of a sample programme's install fee; the stringer gets the rest. */
export const SAMPLE_PLATFORM_FEE_PCT = 20;

export const SHOP_PLANS = {
  free: {
    name: "Shop",
    price: "$0",
    cadence: "forever",
    amountCents: 0,
    features: [
      "Public shop page with online booking",
      `${FREE_SHOP_MONTHLY_BOOKINGS} app bookings a month, unlimited walk-ins`,
      "Job queue with live status for players",
      "Your own job history per customer racket",
    ],
  },
  pro: {
    name: "Shop Pro",
    price: "$39",
    cadence: "per month",
    amountCents: 3900,
    features: [
      "Unlimited app bookings",
      "Full racket history from every stringer (with the player's consent)",
      "Rebook prompts when your customers' strings are due",
      "Paid brand sample installs",
      "Shop insights: regulars, revenue, top strings",
    ],
  },
} as const;

/** Clubs and multi-stringer shops: sold directly for now (benchmark: RacquetPass $99–$149/mo). */
export const SHOP_CLUB = {
  name: "Shop Club",
  price: "$99",
  cadence: "per month",
  features: ["Everything in Shop Pro", "Up to 5 stringers on one queue", "Multi-location reporting", "Priority onboarding"],
} as const;

export const BRAND_PLANS = {
  free: {
    name: "Listing",
    price: "$0",
    cadence: "forever",
    amountCents: 0,
    features: ["Verified brand page", "Manage your string catalogue and specs", "Sponsored placements, pay per click", "Campaign reporting"],
  },
  insights: {
    name: "Insights",
    price: "$490",
    cadence: "per month",
    amountCents: 49000,
    features: [
      "Everything in Listing",
      "Demand: how often the AI recommends you vs. the category",
      "Retention: who re-strings with you and where switchers go",
      "Ratings by string, level and playstyle",
      "Pseudonymised and aggregated, never below 5 players per group",
    ],
  },
  partner: {
    name: "Partner",
    price: "$1,990",
    cadence: "per month",
    amountCents: 199000,
    features: ["Everything in Insights", "Sample programmes through partner stringers", "Sample-to-rebuy tracking", "Quarterly category report"],
  },
} as const;

export const SPONSORED_MIN_CPC_CENTS = 100;
