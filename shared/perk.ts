import { HEVINI_PERK, MEMBER_PERK_LINE, MEMBER_PERK_SHORT, MEMBER_UNLOCK_NOTE, WELCOME_PERK_SHORT, perkPaymentsNeeded } from "./tiers";
import type { UserTier } from "./schema";

/**
 * The Hevini member perk: the link between 10IS and Hevini Sporting's shop, hevini.com.
 *
 * - Pro and Club members (including Lifetime and early $4.99 founder buyers) get a member code
 *   worth $20 off every hevini.com order of $100 or more, for as long as they're members.
 * - Free sign-ups get a one-time welcome code: $10 off a first order of $50 or more.
 *
 * Why fixed dollars, not a percentage: Shopify can't cap a percentage discount without Shopify
 * Plus or a third-party app, and a percentage on a three-racket order is unbounded. A fixed
 * amount is its own cap: no single order can ever cost Hevini more than $20.
 *
 * The numbers live in HEVINI_PERK (shared/tiers.ts): the single source for the app, the emails,
 * the tests and the Shopify set-up in docs/email-guide.md. Change one there and change the
 * Shopify discount to match.
 */
export { HEVINI_PERK, MEMBER_PERK_SHORT, MEMBER_PERK_LINE, WELCOME_PERK_SHORT, MEMBER_UNLOCK_NOTE };

export type PlanInterval = "month" | "year" | "once" | "unknown";

export interface PerkMember {
  tier: UserTier;
  stripeSubscriptionId: string | null;
  planInterval: string | null;
  paidSince: Date | string | null;
  createdAt: Date | string | null;
  planStatus?: string | null;
}

function addMonths(d: Date, n: number) {
  const out = new Date(d);
  const day = out.getUTCDate();
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() + n);
  // 31 Jan + 1 month is the last day of February, as Stripe bills it.
  const last = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(day, last));
  return out;
}

export function isMember(u: Pick<PerkMember, "tier">) {
  return u.tier === "pro" || u.tier === "club";
}

/** How this member pays: a yearly or monthly subscription, or once (Lifetime, the early $4.99 Pro, a comped plan). */
export function billingOf(u: PerkMember): PlanInterval {
  if (u.planInterval === "month" || u.planInterval === "year" || u.planInterval === "once") return u.planInterval;
  // No subscription means a one-time purchase: Lifetime or an early $4.99 founder buyer.
  if (!u.stripeSubscriptionId) return "once";
  // A subscriber from before we recorded billing details: wait until they're filled in from Stripe.
  return "unknown";
}

/**
 * When the member perk switches on. The rule: a plan must have paid at least as much as one
 * discounted order can cost ($20), so nobody can join for a month, take $20 off and leave.
 * Yearly, Lifetime and founder plans clear that with their first payment.
 * Returns null for people who aren't members.
 */
export function memberPerkUnlocksAt(u: PerkMember): Date | null {
  if (!isMember(u)) return null;
  const billing = billingOf(u);
  if (billing === "unknown") return null;
  const since = new Date(u.paidSince ?? u.createdAt ?? 0);
  if (billing !== "month") return since;
  return addMonths(since, perkPaymentsNeeded(u.tier as "pro" | "club") - 1);
}

/** Stripe statuses that mean a payment is failing: the perk pauses until it's paid. */
export const PAYMENT_PROBLEM = ["past_due", "unpaid", "incomplete"];

export function memberPerkActive(u: PerkMember, now: Date) {
  if (u.planStatus && PAYMENT_PROBLEM.includes(u.planStatus)) return false;
  const at = memberPerkUnlocksAt(u);
  return !!at && at.getTime() <= now.getTime();
}

/** What the account page, the success page and the emails show about the perk. */
export type PerkState =
  /** Member with a code that works at checkout now. */
  | "live"
  /** Member whose code is on its way to the store (usually under a minute). */
  | "setting-up"
  /** Member on monthly billing who hasn't paid $20 yet. */
  | "unlocks"
  /** Member, but the hevini.com side isn't switched on yet (store still closed). */
  | "store-closed"
  /** Member whose code is taking much longer than usual to reach the store. */
  | "delayed"
  /** Member whose last payment failed; the code is paused until it's paid. */
  | "payment-issue"
  /** Not a member. */
  | "none";

export interface PerkView {
  state: PerkState;
  member: boolean;
  /** The member code, only when it works at checkout. */
  code: string | null;
  /** A link that applies the code at checkout. */
  href: string | null;
  unlocksAt: string | null;
  /** The code ended because the plan did (shown to people who cancelled). */
  ended: boolean;
  welcome: { code: string; href: string } | null;
  amount: number;
  minOrder: number;
}

/**
 * Hevini's own web shops. If a verified retailer on one of these domains lists offers, 10IS
 * labels them "Our own shop" everywhere they appear, and sorts them exactly like everyone else.
 */
export const HEVINI_DOMAINS = ["hevini.com", "hevinisporting.com"] as const;

export function isHeviniShop(website: string | null | undefined) {
  if (!website) return false;
  let host: string;
  try {
    host = new URL(website.includes("://") ? website : `https://${website}`).hostname.toLowerCase();
  } catch {
    return false;
  }
  return HEVINI_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}
