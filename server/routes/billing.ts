import { Router, type Request } from "express";
import Stripe from "stripe";
import { z } from "zod";
import { LIFETIME, PLANS, lifetimeOnSale, planPrice } from "@shared/tiers";
import type { UserTier } from "@shared/schema";
import { asyncHandler, currentUser, loadUser, publicUser, requireAuth } from "../auth";
import { storage } from "../storage";
import { db } from "../db";
import { brands, planEvents, shops, users } from "@shared/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { parseBody } from "./util";
import { recordPlanChange } from "../plan-events";
import { perkView, reconcileMemberCodes, syncPerkSoon } from "../perk";
import { shopifyConfigured } from "../email/discount";
import { checkoutOptions } from "../checkout-options";

export const billingRouter = Router();

let _stripe: Stripe | null = null;
export function getStripe(): Stripe {
  if (_stripe) return _stripe;
  if (!process.env.STRIPE_SECRET_KEY) throw Object.assign(new Error("Payments aren't configured yet."), { status: 503, expose: true });
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  return _stripe;
}
/** Tests swap in a fake Stripe client. */
export function setStripeForTests(fake: Stripe | null) {
  _stripe = fake;
}

const appUrl = (req: Request) => process.env.APP_URL ?? `${req.protocol}://${req.get("host")}`;

/**
 * Checkout now requires an account, so every payment is tied to a user id.
 * (v1 let logged-out visitors pay with just an email, which created accounts
 * nobody could log into — the main reason paid members "lost" their history.)
 */
billingRouter.post(
  "/api/checkout/:plan(pro|club|lifetime)",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const which = req.params.plan as "pro" | "club" | "lifetime";
    const plan: "pro" | "club" = which === "club" ? "club" : "pro";
    const interval: "month" | "year" = req.query.interval === "month" ? "month" : "year";
    if (user.tier === plan || (plan === "pro" && user.tier === "club")) {
      return res.status(400).json({ message: `You already have ${PLANS[user.tier as "pro" | "club"].name}.` });
    }
    const lifetime = which === "lifetime";
    if (lifetime && !lifetimeOnSale()) {
      return res.status(410).json({ message: `${LIFETIME.name} was available until January 31, 2027. Pro yearly is still open.` });
    }
    const price = lifetime ? { cents: LIFETIME.amountCents } : planPrice(plan, interval);
    const name = lifetime ? LIFETIME.name : `${PLANS[plan].name} (${interval === "year" ? "annual" : "monthly"})`;
    const extra = checkoutOptions(req, { country: user.country, hasCustomer: !!user.stripeCustomerId });
    const session = await getStripe().checkout.sessions.create({
      ...extra.session,
      mode: lifetime ? "payment" : "subscription",
      customer: user.stripeCustomerId ?? undefined,
      customer_email: user.stripeCustomerId ? undefined : user.email,
      client_reference_id: String(user.id),
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: `10IS ${name}` },
            unit_amount: price.cents,
            ...extra.taxBehavior,
            ...(lifetime ? {} : { recurring: { interval } }),
          },
          quantity: 1,
        },
      ],
      success_url: `${appUrl(req)}/payment-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl(req)}/pricing`,
      metadata: { userId: String(user.id), tier: plan, ...(lifetime ? { lifetime: "1" } : { interval }) },
      ...(lifetime ? {} : { subscription_data: { metadata: { userId: String(user.id) } } }),
    });
    res.json({ url: session.url });
  }),
);

/** Subscription states that still count as paying (Stripe retries past_due before giving up). */
const LIVE_SUBSCRIPTION = new Set(["active", "trialing", "past_due"]);

/**
 * A completed Checkout Session stays "paid" for ever, so a subscription checkout
 * only counts while its subscription is still running. Without this, an old
 * session_id from browser history could be replayed after cancelling to get the
 * paid plan back for free.
 */
export async function checkoutStillLive(session: Stripe.Checkout.Session): Promise<boolean> {
  if (session.payment_status === "unpaid") return false;
  const s = session.subscription;
  if (!s) return session.mode !== "subscription"; // one-time payments (Lifetime) stay valid
  const sub = typeof s === "string" ? await getStripe().subscriptions.retrieve(s) : s;
  return LIVE_SUBSCRIPTION.has(sub.status);
}

/** Cancel a subscription now, crediting unused time. One that's already gone is fine; any other failure throws. */
async function cancelSubscription(id: string) {
  try {
    await getStripe().subscriptions.cancel(id, { prorate: true });
  } catch (err) {
    if ((err as { code?: string }).code !== "resource_missing") throw err;
  }
}

/**
 * An upgrade (Pro → Club, Insights → Partner) is a new subscription, so the one it replaces is cancelled.
 * If Stripe can't do that right now, put the old plan back and fail: Stripe sends the webhook again, and
 * the whole change is retried. Otherwise the old subscription would bill for ever with nobody tracking it.
 */
async function cancelReplaced(previous: string, putBack: () => PromiseLike<unknown>) {
  try {
    await cancelSubscription(previous);
  } catch (err) {
    console.error(`[billing] couldn't cancel replaced subscription ${previous}, will retry:`, err instanceof Error ? err.message : err);
    await putBack();
    throw err;
  }
}

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

async function applyCheckoutSession(session: Stripe.Checkout.Session, attempt = 1): Promise<UserTier | null> {
  const userId = Number(session.metadata?.userId ?? session.client_reference_id);
  const tier = session.metadata?.tier as "pro" | "club" | undefined;
  if (!userId || !tier) return null;
  if (!(await checkoutStillLive(session))) return null;
  const user = await storage.getUserById(userId);
  if (!user) return null;
  const subscription = idOf(session.subscription);
  const lifetime = session.metadata?.lifetime === "1";
  const member = user.tier !== "free";
  const ownsLifetime = member && user.planInterval === "once";
  const unchanged = and(eq(users.id, user.id), eq(users.tier, user.tier), sql`${users.stripeSubscriptionId} is not distinct from ${user.stripeSubscriptionId}`);
  // Someone else changed the plan since we read it. Read it again and re-apply: the same checkout is then a
  // no-op, and a different one still gets its replaced subscription cancelled, so nobody pays for two.
  const again = async () => {
    if (attempt < 3) return applyCheckoutSession(session, attempt + 1);
    const now = await storage.getUserById(user.id);
    return now && now.tier !== "free" ? now.tier : null;
  };

  // Lifetime Pro bought by someone already on Club: Club stays, and Lifetime is there when Club ends.
  if (user.tier === "club" && lifetime) {
    if (ownsLifetime) return "club";
    const [kept] = await db.update(users).set({ planInterval: "once", updatedAt: new Date() }).where(unchanged).returning({ id: users.id });
    if (!kept) return again();
    await recordPlanChange({ subjectType: "user", subjectId: user.id, userId: user.id, fromPlan: "club", toPlan: "club", interval: "lifetime", mrrCents: await loggedMrr(user.id), source: "stripe", samePlan: true });
    return "club";
  }
  // A Pro subscription finishing after the member already has Club or Lifetime (an old tab, a late webhook)
  // must not replace what they have. Keep it and cancel the stray subscription.
  if (tier === "pro" && !lifetime && (user.tier === "club" || ownsLifetime)) {
    if (subscription && subscription !== user.stripeSubscriptionId) await cancelSubscription(subscription);
    return user.tier === "free" ? null : user.tier;
  }

  // checkoutStillLive above means an ended subscription (a late webhook, an old success link)
  // never switches the plan, or its Hevini code, back on.
  const billing = lifetime ? "once" : session.metadata?.interval === "month" ? "month" : "year";
  // Lifetime has no subscription: clear the old id, so its ending can't take Lifetime away.
  const nextSubscription = lifetime ? null : subscription ?? user.stripeSubscriptionId;
  // Conditional on the plan we just read: the success page's verify call and the webhook usually arrive
  // together, and only the first may cancel the old subscription and log the change.
  const [updated] = await db
    .update(users)
    .set({
      tier,
      stripeCustomerId: idOf(session.customer) ?? user.stripeCustomerId,
      stripeSubscriptionId: nextSubscription,
      // The Hevini perk counts from when someone started paying. Moving Pro → Club keeps that date
      // (they've been paying all along); a once-off payment beats a subscription interval.
      planInterval: ownsLifetime ? "once" : billing,
      paidSince: member && user.paidSince ? user.paidSince : new Date(),
      // A fresh checkout is paid; later "past due" news arrives by webhook and pauses the perk.
      planStatus: null,
      updatedAt: new Date(),
    })
    .where(unchanged)
    .returning({ tier: users.tier });
  if (!updated) return again();
  if (user.stripeSubscriptionId && user.stripeSubscriptionId !== nextSubscription) {
    await cancelReplaced(user.stripeSubscriptionId, () =>
      db
        .update(users)
        .set({ tier: user.tier, stripeSubscriptionId: user.stripeSubscriptionId, planInterval: user.planInterval, paidSince: user.paidSince, planStatus: user.planStatus })
        .where(and(eq(users.id, user.id), eq(users.tier, tier), sql`${users.stripeSubscriptionId} is not distinct from ${nextSubscription}`)),
    );
  }
  // Plan log for the command centre (no-op when nothing changed, e.g. verify then webhook).
  await recordPlanChange({
    subjectType: "user",
    subjectId: user.id,
    userId: user.id,
    fromPlan: user.tier,
    toPlan: tier,
    interval: lifetime ? "lifetime" : session.metadata?.interval === "month" ? "month" : "year",
    source: "stripe",
    samePlan: lifetime && !ownsLifetime,
  });
  return tier;
}

/** What the plan log says this player pays a month right now. */
async function loggedMrr(userId: number) {
  const [e] = await db
    .select({ mrr: planEvents.mrrCents })
    .from(planEvents)
    .where(and(eq(planEvents.subjectType, "user"), eq(planEvents.subjectId, userId)))
    .orderBy(desc(planEvents.createdAt), desc(planEvents.id))
    .limit(1);
  return e?.mrr ?? 0;
}

/**
 * Shop Pro and brand plans (metadata.kind = "shop" | "brand"), from the webhook or
 * the browser's verify call. Returns the updated row, or null if the session
 * doesn't (or no longer) entitle anything.
 */
export async function applyBusinessCheckout(session: Stripe.Checkout.Session, attempt = 1): Promise<{ kind: "shop"; row: typeof shops.$inferSelect } | { kind: "brand"; row: typeof brands.$inferSelect } | null> {
  if (!(await checkoutStillLive(session))) return null;
  const customer = idOf(session.customer);
  const subscription = idOf(session.subscription);
  const ids = { ...(customer ? { stripeCustomerId: customer } : {}), ...(subscription ? { stripeSubscriptionId: subscription } : {}) };
  if (session.metadata?.kind === "shop" && session.metadata.shopId) {
    const id = Number(session.metadata.shopId);
    const [before] = await db.select({ plan: shops.plan, ownerUserId: shops.ownerUserId, sub: shops.stripeSubscriptionId }).from(shops).where(eq(shops.id, id));
    if (!before) return null;
    // Only the first of verify and webhook gets to switch the plan, cancel the old subscription and log it.
    const [row] = await db
      .update(shops)
      .set({ plan: "pro", ...ids })
      .where(and(eq(shops.id, id), eq(shops.plan, before.plan), sql`${shops.stripeSubscriptionId} is not distinct from ${before.sub}`))
      .returning();
    if (!row) {
      if (attempt < 3) return applyBusinessCheckout(session, attempt + 1);
      const [now] = await db.select().from(shops).where(eq(shops.id, id));
      return now && now.stripeSubscriptionId === subscription ? { kind: "shop" as const, row: now } : null;
    }
    if (before.sub && subscription && before.sub !== subscription) {
      await cancelReplaced(before.sub, () => db.update(shops).set({ plan: before.plan, stripeSubscriptionId: before.sub }).where(and(eq(shops.id, id), eq(shops.stripeSubscriptionId, subscription))));
    }
    await recordPlanChange({ subjectType: "shop", subjectId: id, userId: before.ownerUserId, fromPlan: before.plan, toPlan: "pro", interval: "month", source: "stripe" });
    return { kind: "shop" as const, row };
  }
  if (session.metadata?.kind === "brand" && session.metadata.brandId) {
    const id = Number(session.metadata.brandId);
    const plan = session.metadata.plan === "partner" ? "partner" : "insights";
    const [before] = await db.select({ plan: brands.plan, ownerUserId: brands.ownerUserId, sub: brands.stripeSubscriptionId }).from(brands).where(eq(brands.id, id));
    if (!before) return null;
    // Only the first of verify and webhook gets to switch the plan, cancel the old subscription and log it.
    const [row] = await db
      .update(brands)
      .set({ plan, ...ids })
      .where(and(eq(brands.id, id), eq(brands.plan, before.plan), sql`${brands.stripeSubscriptionId} is not distinct from ${before.sub}`))
      .returning();
    if (!row) {
      if (attempt < 3) return applyBusinessCheckout(session, attempt + 1);
      const [now] = await db.select().from(brands).where(eq(brands.id, id));
      return now && now.stripeSubscriptionId === subscription ? { kind: "brand" as const, row: now } : null;
    }
    if (before.sub && subscription && before.sub !== subscription) {
      await cancelReplaced(before.sub, () => db.update(brands).set({ plan: before.plan, stripeSubscriptionId: before.sub }).where(and(eq(brands.id, id), eq(brands.stripeSubscriptionId, subscription))));
    }
    await recordPlanChange({ subjectType: "brand", subjectId: id, userId: before.ownerUserId, fromPlan: before.plan, toPlan: plan, interval: "month", source: "stripe" });
    return { kind: "brand" as const, row };
  }
  return null;
}

billingRouter.post(
  "/api/checkout/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(z.object({ session_id: z.string().min(1).max(300) }), req.body, res);
    if (!data) return;
    const session = await getStripe().checkout.sessions.retrieve(data.session_id);
    if (String(session.metadata?.userId ?? session.client_reference_id) !== String(user.id)) {
      return res.status(403).json({ message: "This payment belongs to a different account." });
    }
    // The success page runs this once, right after paying. An old receipt link opened again after the
    // plan has been cancelled must not switch the plan (and its Hevini code) back on.
    const stale = typeof session.created === "number" && Date.now() - session.created * 1000 > 2 * 86_400_000;
    const tier = stale ? (user.tier === "free" ? null : user.tier) : await applyCheckoutSession(session);
    if (!tier) return res.status(402).json({ message: stale ? "This payment link has expired. Check your plan in your account." : "Payment isn't complete yet." });
    req.user = undefined;
    const fresh = await loadUser(req);
    // Make the member code now so the success page can talk about it; Shopify catches up in seconds.
    await reconcileMemberCodes({ userIds: [user.id] });
    syncPerkSoon(user.id);
    res.json({ success: true, tier, user: publicUser(fresh), perk: fresh ? await perkView(fresh) : null });
  }),
);

billingRouter.post(
  "/api/webhooks/stripe",
  asyncHandler(async (req, res) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return res.status(503).json({ message: "Webhook secret not configured" });
    let event: Stripe.Event;
    try {
      event = getStripe().webhooks.constructEvent(
        req.rawBody as Buffer,
        req.headers["stripe-signature"] as string,
        secret,
      );
    } catch {
      return res.status(400).json({ message: "Webhook signature verification failed" });
    }

    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.metadata?.kind === "shop" || session.metadata?.kind === "brand") await applyBusinessCheckout(session);
      else if (await applyCheckoutSession(session)) syncPerkSoon(Number(session.metadata?.userId ?? session.client_reference_id));
    } else if (event.type === "customer.subscription.deleted" || event.type === "customer.subscription.updated") {
      const sub = event.data.object as Stripe.Subscription;
      const ended = event.type === "customer.subscription.deleted" || ["canceled", "unpaid", "incomplete_expired"].includes(sub.status);
      if (!ended && !(sub.metadata?.kind === "shop" || sub.metadata?.kind === "brand")) {
        // Still running but maybe behind on payment: the Hevini perk pauses while a payment is failing.
        const [owner] = await db.select().from(users).where(eq(users.stripeSubscriptionId, sub.id));
        if (owner && owner.planStatus !== sub.status) {
          await storage.updateUser(owner.id, { planStatus: sub.status });
          syncPerkSoon(owner.id);
        }
      }
      if (ended && (sub.metadata?.kind === "shop" || sub.metadata?.kind === "brand")) {
        const shopRows = await db.select({ id: shops.id, plan: shops.plan, ownerUserId: shops.ownerUserId }).from(shops).where(eq(shops.stripeSubscriptionId, sub.id));
        const brandRows = await db.select({ id: brands.id, plan: brands.plan, ownerUserId: brands.ownerUserId }).from(brands).where(eq(brands.stripeSubscriptionId, sub.id));
        await db.update(shops).set({ plan: "free", stripeSubscriptionId: null }).where(eq(shops.stripeSubscriptionId, sub.id));
        await db.update(brands).set({ plan: "free", stripeSubscriptionId: null }).where(eq(brands.stripeSubscriptionId, sub.id));
        for (const x of shopRows) await recordPlanChange({ subjectType: "shop", subjectId: x.id, userId: x.ownerUserId, fromPlan: x.plan, toPlan: "free", interval: null, mrrCents: 0, source: "stripe" });
        for (const x of brandRows) await recordPlanChange({ subjectType: "brand", subjectId: x.id, userId: x.ownerUserId, fromPlan: x.plan, toPlan: "free", interval: null, mrrCents: 0, source: "stripe" });
      } else if (ended) {
        const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
        const byMeta = sub.metadata?.userId ? await storage.getUserById(Number(sub.metadata.userId)) : undefined;
        const user = byMeta ?? (await storage.getUserByStripeCustomerId(customerId));
        if (user && user.tier !== "free" && user.stripeSubscriptionId === sub.id) {
          // The plan has ended, so the Hevini member code stops working too.
          // Someone who also owns Lifetime Pro keeps that; only the subscription is over.
          const lifetime = user.planInterval === "once";
          const next = lifetime ? "pro" : "free";
          await storage.updateUser(user.id, lifetime ? { tier: next, stripeSubscriptionId: null, planStatus: null } : { tier: next, stripeSubscriptionId: null, planInterval: null, paidSince: null, planStatus: null });
          await recordPlanChange({ subjectType: "user", subjectId: user.id, userId: user.id, fromPlan: user.tier, toPlan: next, interval: null, mrrCents: 0, source: "stripe" });
          syncPerkSoon(user.id);
        }
      }
    }
    res.json({ received: true });
  }),
);

/** Is hevini.com taking 10IS member codes yet? Lets the pricing page say so honestly. */
billingRouter.get("/api/hevini", (_req, res) => {
  res.json({ open: shopifyConfigured("member") });
});

billingRouter.post(
  "/api/account/cancel-subscription",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    if (!user.stripeSubscriptionId) return res.status(400).json({ message: "You don't have an active subscription." });
    const sub = await getStripe().subscriptions.update(user.stripeSubscriptionId, { cancel_at_period_end: true });
    res.json({ cancelAt: sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : null });
  }),
);

billingRouter.post(
  "/api/account/billing-portal",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    if (!user.stripeCustomerId) return res.status(400).json({ message: "No billing history yet." });
    const portal = await getStripe().billingPortal.sessions.create({
      customer: user.stripeCustomerId,
      return_url: `${appUrl(req)}/account?tab=plan`,
    });
    res.json({ url: portal.url });
  }),
);
