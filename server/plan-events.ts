import { planEvents } from "@shared/schema";
import { BRAND_PLANS, PLANS, SHOP_PLANS } from "@shared/tiers";
import { db } from "./db";

export type PlanSubject = "user" | "shop" | "brand";
export type PlanInterval = "month" | "year" | "lifetime" | null;

/**
 * Monthly recurring revenue for a plan at list price, in cents.
 * Annual plans count as 1/12 of the annual price (Stripe's MRR convention);
 * lifetime purchases and free plans add nothing.
 */
export function listMrrCents(subject: PlanSubject, plan: string, interval: PlanInterval = "month"): number {
  if (interval === "lifetime") return 0;
  if (subject === "user") {
    if (plan !== "pro" && plan !== "club") return 0;
    const p = PLANS[plan];
    return interval === "year" ? Math.round(p.annualCents / 12) : p.amountCents;
  }
  if (subject === "shop") return plan === "pro" ? SHOP_PLANS.pro.amountCents : 0;
  if (plan === "insights" || plan === "partner") return BRAND_PLANS[plan].amountCents;
  return 0;
}

export function planLabel(subject: PlanSubject, plan: string): string {
  if (subject === "user") return plan === "pro" ? "Pro" : plan === "club" ? "Club" : "Free";
  if (subject === "shop") return plan === "pro" ? "Shop Pro" : "Shop";
  return plan === "insights" ? "Insights" : plan === "partner" ? "Partner" : "Listing";
}

/** Log a plan change. Never throws — billing must not fail because analytics did. */
export async function recordPlanChange(e: {
  subjectType: PlanSubject;
  subjectId: number;
  userId?: number | null;
  fromPlan: string;
  toPlan: string;
  interval?: PlanInterval;
  mrrCents?: number;
  source: "stripe" | "admin" | "seed";
  at?: Date;
  /** Log it even though the plan's name stays the same (Pro monthly → Lifetime Pro). */
  samePlan?: boolean;
}): Promise<void> {
  if (e.fromPlan === e.toPlan && !e.samePlan) return;
  try {
    await db.insert(planEvents).values({
      subjectType: e.subjectType,
      subjectId: e.subjectId,
      userId: e.userId ?? null,
      fromPlan: e.fromPlan,
      toPlan: e.toPlan,
      interval: e.interval ?? null,
      mrrCents: e.mrrCents ?? listMrrCents(e.subjectType, e.toPlan, e.interval ?? "month"),
      source: e.source,
      ...(e.at ? { createdAt: e.at } : {}),
    });
  } catch (err) {
    console.error("[plan-events] failed:", err);
  }
}
