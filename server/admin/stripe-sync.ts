import type { Router } from "express";
import type Stripe from "stripe";
import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { planEvents, users } from "@shared/schema";
import { asyncHandler } from "../auth";
import { httpError } from "../b2b";
import { db } from "../db";
import { getStripe } from "../routes/billing";
import { invalidateFacts } from "./facts";
import { invalidateStripeRevenue, monthlyCents } from "./stripe-revenue";

/**
 * Plans vs Stripe: for every player on a paid tier with a saved Stripe subscription,
 * ask Stripe whether it's really billing, and how much.
 *
 * Why: accounts carried over from the first version of 10IS have a subscription id
 * saved but nothing in the plan log, so the dashboard assumed today's list price for
 * them, even when the subscription had long ended (or was a $1.99 v1 plan).
 *
 * GET previews, POST applies. Applying never changes what anyone can use in the app:
 * it only writes the plan log (so MRR is what Stripe bills) and, for live subscriptions
 * missing it, adds the 10IS account to the subscription's metadata so it links next time.
 * No Stripe ids or card details leave the server.
 */

export interface SyncRow {
  userId: number;
  name: string;
  plan: string;
  status: "billing" | "not-billing";
  stripeStatus: string;
  loggedMrrCents: number | null;
  stripeMrrCents: number;
  action: "none" | "record-billing" | "record-not-billing";
  linkMetadata: boolean;
}

const BILLING = new Set(["active", "past_due"]);

async function latestLoggedMrr(userId: number): Promise<number | null> {
  const [e] = await db
    .select({ mrr: planEvents.mrrCents })
    .from(planEvents)
    .where(and(eq(planEvents.subjectType, "user"), eq(planEvents.subjectId, userId)))
    .orderBy(desc(planEvents.createdAt), desc(planEvents.id))
    .limit(1);
  return e ? e.mrr : null;
}

async function inspect(stripe: Stripe) {
  const rows = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, tier: users.tier, sub: users.stripeSubscriptionId })
    .from(users)
    .where(and(ne(users.tier, "free"), isNotNull(users.stripeSubscriptionId), eq(users.isAdmin, false)));

  const out: Array<SyncRow & { sub: Stripe.Subscription | null; subId: string }> = [];
  for (const u of rows) {
    let sub: Stripe.Subscription | null = null;
    try {
      sub = await stripe.subscriptions.retrieve(u.sub!);
    } catch (err) {
      // Only "no such subscription" (deleted, test mode, another Stripe account) means not billing here.
      // A timeout or a bad key must stop the check, or real revenue would be logged as $0.
      if ((err as { code?: string }).code !== "resource_missing") throw httpError(502, "Stripe didn't answer, so nothing was checked or changed. Try again in a minute.");
      sub = null;
    }
    const billing = !!sub && BILLING.has(sub.status);
    let cents = 0;
    if (billing) {
      for (const it of sub!.items?.data ?? []) {
        const rec = it.price?.recurring;
        if (!rec || it.price.unit_amount == null || rec.usage_type === "metered") continue;
        cents += monthlyCents(it.price.unit_amount, it.quantity ?? 1, rec.interval, rec.interval_count);
      }
    }
    const stripeMrrCents = Math.round(cents);
    const logged = await latestLoggedMrr(u.id);
    const action: SyncRow["action"] =
      logged === stripeMrrCents ? "none" : billing ? "record-billing" : "record-not-billing";
    out.push({
      userId: u.id,
      name: [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email.split("@")[0],
      plan: u.tier,
      status: billing ? "billing" : "not-billing",
      stripeStatus: sub?.status ?? "not found",
      loggedMrrCents: logged,
      stripeMrrCents,
      action,
      linkMetadata: billing && !(Number((sub!.metadata as Record<string, string>)?.userId) > 0),
      sub,
      subId: u.sub!,
    });
  }
  return out;
}

const publicRow = ({ sub: _s, subId: _i, ...r }: SyncRow & { sub: unknown; subId: string }): SyncRow => r;

export function registerStripeSync(r: Router) {
  r.get(
    "/api/admin/cc/stripe-sync",
    asyncHandler(async (_req, res) => {
      let stripe: Stripe;
      try {
        stripe = getStripe();
      } catch {
        return res.json({ available: false, rows: [], changes: 0 });
      }
      const rows = (await inspect(stripe)).map(publicRow);
      res.json({ available: true, rows, changes: rows.filter((x) => x.action !== "none" || x.linkMetadata).length });
    }),
  );

  r.post(
    "/api/admin/cc/stripe-sync",
    asyncHandler(async (_req, res) => {
      let stripe: Stripe;
      try {
        stripe = getStripe();
      } catch {
        return res.status(400).json({ message: "Stripe isn't configured." });
      }
      const rows = await inspect(stripe);
      let applied = 0;
      for (const x of rows) {
        if (x.action !== "none") {
          const billing = x.action === "record-billing";
          const interval = billing ? (x.sub!.items?.data?.[0]?.price?.recurring?.interval === "year" ? "year" : "month") : null;
          await db.insert(planEvents).values({
            subjectType: "user",
            subjectId: x.userId,
            userId: x.userId,
            // A live subscription's first entry is its start; anything else corrects the same plan.
            fromPlan: billing && x.loggedMrrCents == null ? "free" : x.plan,
            toPlan: x.plan,
            mrrCents: x.stripeMrrCents,
            interval,
            source: "stripe",
            // A live subscription counts from when it started; an ended one from now.
            ...(billing && x.loggedMrrCents == null && x.sub?.start_date ? { createdAt: new Date(x.sub.start_date * 1000) } : {}),
          });
          applied++;
        }
        if (x.linkMetadata) {
          await stripe.subscriptions.update(x.subId, { metadata: { ...(x.sub!.metadata as Record<string, string>), userId: String(x.userId) } });
          applied++;
        }
      }
      invalidateFacts();
      invalidateStripeRevenue();
      res.json({ applied, rows: rows.map(publicRow) });
    }),
  );
}
