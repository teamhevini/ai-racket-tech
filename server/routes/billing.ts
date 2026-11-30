import { Router, type Request } from "express";
import Stripe from "stripe";
import { z } from "zod";
import { LIFETIME, PLANS, planPrice } from "@shared/tiers";
import type { UserTier } from "@shared/schema";
import { asyncHandler, currentUser, loadUser, publicUser, requireAuth } from "../auth";
import { storage } from "../storage";
import { db } from "../db";
import { brands, shops } from "@shared/schema";
import { eq } from "drizzle-orm";
import { parseBody } from "./util";
import { recordPlanChange } from "../plan-events";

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
    const price = lifetime ? { cents: LIFETIME.amountCents } : planPrice(plan, interval);
    const name = lifetime ? LIFETIME.name : `${PLANS[plan].name} (${interval === "year" ? "annual" : "monthly"})`;
    const session = await getStripe().checkout.sessions.create({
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

/**
 * An upgrade (Pro → Club, Insights → Partner) is a new subscription. Cancel the
 * one it replaces so the customer isn't billed for both. The unused time is
 * credited to the customer's balance (prorate).
 */
async function cancelReplacedSubscription(previous: string | null | undefined, next: string | null | undefined) {
  if (!previous || !next || previous === next) return;
  try {
    await getStripe().subscriptions.cancel(previous, { prorate: true });
  } catch (err) {
    // Already cancelled, or unknown to this Stripe account: nothing left to bill.
    console.error(`[billing] couldn't cancel replaced subscription ${previous}:`, err instanceof Error ? err.message : err);
  }
}

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === "string" ? x : x?.id ?? null);

async function applyCheckoutSession(session: Stripe.Checkout.Session): Promise<UserTier | null> {
  const userId = Number(session.metadata?.userId ?? session.client_reference_id);
  const tier = session.metadata?.tier as "pro" | "club" | undefined;
  if (!userId || !tier) return null;
  if (!(await checkoutStillLive(session))) return null;
  const user = await storage.getUserById(userId);
  if (!user) return null;
  // Never downgrade Club to Pro because of an old Pro receipt.
  const nextTier: UserTier = user.tier === "club" && tier === "pro" ? "club" : tier;
  const subscription = idOf(session.subscription);
  await storage.updateUser(user.id, {
    tier: nextTier,
    stripeCustomerId: idOf(session.customer) ?? user.stripeCustomerId,
    stripeSubscriptionId: subscription ?? user.stripeSubscriptionId,
  });
  await cancelReplacedSubscription(user.stripeSubscriptionId, subscription);
  // Plan log for the command centre (no-op when the tier didn't change, e.g. verify then webhook).
  const interval = session.metadata?.lifetime === "1" ? "lifetime" : session.metadata?.interval === "month" ? "month" : "year";
  await recordPlanChange({ subjectType: "user", subjectId: user.id, userId: user.id, fromPlan: user.tier, toPlan: nextTier, interval, source: "stripe" });
  return nextTier;
}

/**
 * Shop Pro and brand plans (metadata.kind = "shop" | "brand"), from the webhook or
 * the browser's verify call. Returns the updated row, or null if the session
 * doesn't (or no longer) entitle anything.
 */
export async function applyBusinessCheckout(session: Stripe.Checkout.Session) {
  if (!(await checkoutStillLive(session))) return null;
  const customer = idOf(session.customer);
  const subscription = idOf(session.subscription);
  const ids = { ...(customer ? { stripeCustomerId: customer } : {}), ...(subscription ? { stripeSubscriptionId: subscription } : {}) };
  if (session.metadata?.kind === "shop" && session.metadata.shopId) {
    const id = Number(session.metadata.shopId);
    const [before] = await db.select({ plan: shops.plan, ownerUserId: shops.ownerUserId, sub: shops.stripeSubscriptionId }).from(shops).where(eq(shops.id, id));
    if (!before) return null;
    const [row] = await db.update(shops).set({ plan: "pro", ...ids }).where(eq(shops.id, id)).returning();
    await cancelReplacedSubscription(before.sub, subscription);
    await recordPlanChange({ subjectType: "shop", subjectId: id, userId: before.ownerUserId, fromPlan: before.plan, toPlan: "pro", interval: "month", source: "stripe" });
    return { kind: "shop" as const, row };
  }
  if (session.metadata?.kind === "brand" && session.metadata.brandId) {
    const id = Number(session.metadata.brandId);
    const plan = session.metadata.plan === "partner" ? "partner" : "insights";
    const [before] = await db.select({ plan: brands.plan, ownerUserId: brands.ownerUserId, sub: brands.stripeSubscriptionId }).from(brands).where(eq(brands.id, id));
    if (!before) return null;
    const [row] = await db.update(brands).set({ plan, ...ids }).where(eq(brands.id, id)).returning();
    await cancelReplacedSubscription(before.sub, subscription);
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
    const tier = await applyCheckoutSession(session);
    if (!tier) return res.status(402).json({ message: "Payment isn't complete yet." });
    req.user = undefined;
    res.json({ success: true, tier, user: publicUser(await loadUser(req)) });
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
      else await applyCheckoutSession(session);
    } else if (event.type === "customer.subscription.deleted" || event.type === "customer.subscription.updated") {
      const sub = event.data.object as Stripe.Subscription;
      const ended = event.type === "customer.subscription.deleted" || ["canceled", "unpaid", "incomplete_expired"].includes(sub.status);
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
          await storage.updateUser(user.id, { tier: "free", stripeSubscriptionId: null });
          await recordPlanChange({ subjectType: "user", subjectId: user.id, userId: user.id, fromPlan: user.tier, toPlan: "free", interval: null, mrrCents: 0, source: "stripe" });
        }
      }
    }
    res.json({ received: true });
  }),
);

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
