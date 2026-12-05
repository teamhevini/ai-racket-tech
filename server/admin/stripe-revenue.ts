import type Stripe from "stripe";
import { BRAND_PLANS, PLANS, SHOP_PLANS } from "@shared/tiers";
import { getStripe } from "../routes/billing";
import type { PlanSubject } from "../plan-events";

/**
 * Live MRR from Stripe, for reconciling the in-app plan log against what Stripe bills.
 *
 * Stripe's definition: MRR = monthly-normalised value of `active` + `past_due`
 * subscriptions (annual ÷ 12), excluding trials, canceled and incomplete ones.
 * Each subscription maps to a 10IS subject via its metadata (set at checkout):
 * `kind=shop|brand` + `shopId|brandId`, or `userId` for player plans.
 *
 * Nothing Stripe-identifying leaves this module: no customer, subscription or
 * payment ids, no card details. Only subject keys, plan names, statuses and amounts.
 */

export interface StripeSubjectMrr {
  /** "user:12" | "shop:3" | "brand:4", or null when the subscription has no 10IS metadata. */
  key: string | null;
  subjectType: PlanSubject | null;
  subjectId: number | null;
  plan: string;
  mrrCents: number;
  status: string;
}

export type StripeRevenue =
  | { available: true; mode: "test" | "live"; mrrCents: number; activeCount: number; subjects: StripeSubjectMrr[]; unlinked: number; fetchedAt: string }
  | { available: false; error: string };

const MRR_STATUSES = new Set(["active", "past_due"]);
const TTL_MS = 5 * 60_000;

/** Monthly cents for one subscription item (Stripe's normalisation). */
export function monthlyCents(unitAmount: number, quantity: number, interval: string, intervalCount = 1): number {
  const per = unitAmount * (quantity || 1);
  const n = intervalCount || 1;
  switch (interval) {
    case "year":
      return per / 12 / n;
    case "week":
      return (per * 52) / 12 / n;
    case "day":
      return (per * 365) / 12 / n;
    default:
      return per / n;
  }
}

/** Best guess at the 10IS plan a subscription is for, from its subject and price. */
export function planFromPrice(subject: PlanSubject | null, unitAmount: number, interval: string): string {
  if (subject === "shop") return "pro";
  if (subject === "brand") {
    if (unitAmount === BRAND_PLANS.partner.amountCents) return "partner";
    if (unitAmount === BRAND_PLANS.insights.amountCents) return "insights";
    return unitAmount > BRAND_PLANS.insights.amountCents ? "partner" : "insights";
  }
  if (subject === "user") {
    const yearly = interval === "year";
    if (unitAmount === (yearly ? PLANS.club.annualCents : PLANS.club.amountCents)) return "club";
    if (unitAmount === (yearly ? PLANS.pro.annualCents : PLANS.pro.amountCents)) return "pro";
    const proRef = yearly ? PLANS.pro.annualCents : PLANS.pro.amountCents;
    return unitAmount > proRef ? "club" : "pro";
  }
  if (unitAmount === SHOP_PLANS.pro.amountCents) return "pro";
  return "unknown";
}

function subjectOf(meta: Record<string, string> | null | undefined): { type: PlanSubject; id: number } | null {
  if (!meta) return null;
  if (meta.kind === "shop" && Number(meta.shopId) > 0) return { type: "shop", id: Number(meta.shopId) };
  if (meta.kind === "brand" && Number(meta.brandId) > 0) return { type: "brand", id: Number(meta.brandId) };
  if (Number(meta.userId) > 0) return { type: "user", id: Number(meta.userId) };
  return null;
}

/** Iterate every subscription, auto-paginating (real SDK) or reading `.data` (simple fakes). */
async function listAll(stripe: Stripe): Promise<Stripe.Subscription[]> {
  // The price object is included on subscription items by default, so nothing to expand.
  const list = stripe.subscriptions.list({ status: "all", limit: 100 }) as unknown as AsyncIterable<Stripe.Subscription> & PromiseLike<{ data: Stripe.Subscription[] }>;
  const out: Stripe.Subscription[] = [];
  if (list && typeof (list as AsyncIterable<unknown>)[Symbol.asyncIterator] === "function") {
    for await (const s of list) {
      out.push(s);
      if (out.length >= 20_000) break; // safety valve
    }
    return out;
  }
  const page = await list;
  return page?.data ?? [];
}

export function normalise(subs: Stripe.Subscription[]): { subjects: StripeSubjectMrr[]; unlinked: number } {
  const bySubject = new Map<string, StripeSubjectMrr>();
  const loose: StripeSubjectMrr[] = [];
  for (const s of subs) {
    if (!MRR_STATUSES.has(s.status)) continue;
    let cents = 0;
    let topAmount = 0;
    let topInterval = "month";
    for (const it of s.items?.data ?? []) {
      const price = it.price;
      const rec = price?.recurring;
      if (!price || !rec || price.unit_amount == null) continue;
      if (rec.usage_type === "metered") continue; // Stripe leaves metered usage out of MRR
      cents += monthlyCents(price.unit_amount, it.quantity ?? 1, rec.interval, rec.interval_count);
      if (price.unit_amount >= topAmount) {
        topAmount = price.unit_amount;
        topInterval = rec.interval;
      }
    }
    if (cents <= 0) continue;
    const subj = subjectOf(s.metadata as Record<string, string>);
    const row: StripeSubjectMrr = {
      key: subj ? `${subj.type}:${subj.id}` : null,
      subjectType: subj?.type ?? null,
      subjectId: subj?.id ?? null,
      plan: planFromPrice(subj?.type ?? null, topAmount, topInterval),
      mrrCents: cents,
      status: s.status,
    };
    if (!row.key) {
      loose.push(row);
      continue;
    }
    // One subject, one subscriber (Stripe counts one per customer): sum duplicates.
    const prev = bySubject.get(row.key);
    if (prev) {
      prev.mrrCents += row.mrrCents;
      if (row.status === "past_due") prev.status = "past_due";
    } else bySubject.set(row.key, row);
  }
  const subjects = [...bySubject.values(), ...loose].map((r) => ({ ...r, mrrCents: Math.round(r.mrrCents) }));
  return { subjects, unlinked: loose.length };
}

let cache: { at: number; client: unknown; p: Promise<StripeRevenue> } | null = null;

/** Tests change the fake client between calls. */
export function invalidateStripeRevenue() {
  cache = null;
}

/**
 * Stripe MRR, cached for five minutes. Returns null when Stripe isn't configured,
 * and `{ available: false }` (with a generic message) when the call fails.
 */
export async function loadStripeRevenue(): Promise<StripeRevenue | null> {
  let stripe: Stripe;
  try {
    stripe = getStripe();
  } catch {
    return null; // payments not configured
  }
  if (cache && cache.client === stripe && Date.now() - cache.at < TTL_MS) return cache.p;
  const key = process.env.STRIPE_SECRET_KEY ?? "";
  const mode: "test" | "live" = key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test";
  const p: Promise<StripeRevenue> = (async () => {
    try {
      const { subjects, unlinked } = normalise(await listAll(stripe));
      return {
        available: true as const,
        mode,
        mrrCents: subjects.reduce((a, s) => a + s.mrrCents, 0),
        activeCount: subjects.length,
        subjects,
        unlinked,
        fetchedAt: new Date().toISOString(),
      };
    } catch (err) {
      // Log the type only: Stripe error messages can echo ids.
      console.error("[admin] Stripe revenue fetch failed:", (err as { type?: string })?.type ?? (err as Error)?.name ?? "error");
      cache = null;
      return { available: false as const, error: "Couldn't reach Stripe just now. Showing the plan log." };
    }
  })();
  cache = { at: Date.now(), client: stripe, p };
  return p;
}
