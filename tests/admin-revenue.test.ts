import { afterEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getApp, makeBrand, makeShop, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { planEvents } from "../shared/schema";
import { applyBusinessCheckout, setStripeForTests } from "../server/routes/billing";
import { invalidateFacts, type Facts, type FactPlanEvent } from "../server/admin/facts";
import { invalidateStripeRevenue } from "../server/admin/stripe-revenue";
import { movementsBetween, rollsForward, subscriberChurn } from "../server/admin/revenue";
import { PLANS, SHOP_PLANS, BRAND_PLANS } from "../shared/tiers";

async function admin() {
  const a = await signUp();
  await storage.updateUser(a.user.id, { isAdmin: true });
  return a;
}

/** Fake Stripe whose checkout session is whatever the test sets. */
let session: Record<string, any> = {};
let webhookEvent: Record<string, any> = {};
function fakeStripe(extra: Record<string, any> = {}) {
  setStripeForTests({
    checkout: { sessions: { retrieve: async () => session, create: async () => ({ url: "https://checkout.stripe.test/x" }) } },
    webhooks: { constructEvent: () => webhookEvent },
    ...extra,
    subscriptions: { retrieve: async (id: string) => ({ id, status: "active" }), cancel: async () => ({}), ...(extra.subscriptions ?? {}) },
  } as any);
}

async function verifyPlayer(p: Awaited<ReturnType<typeof signUp>>, tier: "pro" | "club", interval: "month" | "year" | "lifetime") {
  session = {
    payment_status: "paid",
    customer: `cus_${p.user.id}`,
    subscription: interval === "lifetime" ? null : `sub_${p.user.id}`,
    metadata: { userId: String(p.user.id), tier, ...(interval === "lifetime" ? { lifetime: "1" } : { interval }) },
  };
  const res = await p.agent.post("/api/checkout/verify").send({ session_id: "cs_x" });
  expect(res.status).toBe(200);
}

const eventsFor = (subjectType: string, subjectId: number) =>
  db.select().from(planEvents).where(and(eq(planEvents.subjectType, subjectType), eq(planEvents.subjectId, subjectId)));

async function revenue(a: Awaited<ReturnType<typeof signUp>>, qs = "range=30d") {
  invalidateFacts();
  invalidateStripeRevenue();
  const res = await a.agent.get(`/api/admin/cc/revenue?${qs}`);
  expect(res.status).toBe(200);
  return res.body;
}

afterEach(() => {
  setStripeForTests(null);
  invalidateStripeRevenue();
});

describe("plan change logging", () => {
  it("logs checkout, webhook cancellations and admin changes with the right from/to and MRR", async () => {
    await getApp();
    fakeStripe();
    const monthly = await signUp();
    await verifyPlayer(monthly, "pro", "month");
    const annual = await signUp();
    await verifyPlayer(annual, "club", "year");
    const lifetime = await signUp();
    await verifyPlayer(lifetime, "pro", "lifetime");
    // A second verify (browser + webhook) doesn't double-log.
    await verifyPlayer(monthly, "pro", "month");

    expect(await eventsFor("user", monthly.user.id)).toEqual([
      expect.objectContaining({ fromPlan: "free", toPlan: "pro", interval: "month", mrrCents: PLANS.pro.amountCents, source: "stripe" }),
    ]);
    expect((await eventsFor("user", annual.user.id))[0]).toMatchObject({ toPlan: "club", interval: "year", mrrCents: Math.round(PLANS.club.annualCents / 12) });
    expect((await eventsFor("user", lifetime.user.id))[0]).toMatchObject({ toPlan: "pro", interval: "lifetime", mrrCents: 0 });

    const shop = await makeShop();
    await applyBusinessCheckout({ payment_status: "paid", customer: "cus_s", subscription: `sub_shop_${shop.shop.id}`, metadata: { kind: "shop", shopId: String(shop.shop.id) } } as any);
    expect((await eventsFor("shop", shop.shop.id))[0]).toMatchObject({ fromPlan: "free", toPlan: "pro", mrrCents: SHOP_PLANS.pro.amountCents, userId: shop.user.id });
    const brand = await makeBrand();
    await applyBusinessCheckout({ payment_status: "paid", customer: "cus_b", subscription: "sub_b", metadata: { kind: "brand", brandId: String(brand.brand.id), plan: "insights" } } as any);
    expect((await eventsFor("brand", brand.brand.id))[0]).toMatchObject({ fromPlan: "free", toPlan: "insights", mrrCents: BRAND_PLANS.insights.amountCents });

    // Webhook cancellations: player and shop drop to free with zero MRR.
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    const app = await getApp();
    webhookEvent = { type: "customer.subscription.deleted", data: { object: { id: `sub_${monthly.user.id}`, status: "canceled", customer: `cus_${monthly.user.id}`, metadata: { userId: String(monthly.user.id) } } } };
    expect((await request(app).post("/api/webhooks/stripe").set("stripe-signature", "t").send({})).status).toBe(200);
    webhookEvent = { type: "customer.subscription.deleted", data: { object: { id: `sub_shop_${shop.shop.id}`, status: "canceled", customer: "cus_s", metadata: { kind: "shop", shopId: String(shop.shop.id) } } } };
    expect((await request(app).post("/api/webhooks/stripe").set("stripe-signature", "t").send({})).status).toBe(200);
    delete process.env.STRIPE_WEBHOOK_SECRET;
    expect((await eventsFor("user", monthly.user.id))[1]).toMatchObject({ fromPlan: "pro", toPlan: "free", mrrCents: 0, source: "stripe" });
    expect((await eventsFor("shop", shop.shop.id))[1]).toMatchObject({ fromPlan: "pro", toPlan: "free", mrrCents: 0 });

    // Admin manual change: logged with source "admin"; a comp (no subscription) adds no MRR.
    const a = await admin();
    const comp = await signUp();
    expect((await a.agent.patch(`/api/admin/users/${comp.user.id}/tier`).send({ tier: "club" })).status).toBe(200);
    expect((await eventsFor("user", comp.user.id))[0]).toMatchObject({ fromPlan: "free", toPlan: "club", source: "admin", mrrCents: 0 });

    // Lifetime shows up as one-time revenue, not MRR.
    const body = await revenue(a);
    expect(body.lifetime.inRange).toBeGreaterThanOrEqual(1);
    expect(body.cancellations.some((c: { name: string; toPlan: string }) => c.name === "Test Player" && c.toPlan === "Free")).toBe(true);
  });
});

describe("revenue numbers", () => {
  it("MRR moves by exactly the list prices of the paid plans created", async () => {
    await getApp();
    const a = await admin();
    const before = await revenue(a);

    fakeStripe();
    const club = await signUp();
    await verifyPlayer(club, "club", "month");
    const pro = await signUp();
    await verifyPlayer(pro, "pro", "year");
    const shop = await makeShop();
    await applyBusinessCheckout({ payment_status: "paid", subscription: "sub_s2", metadata: { kind: "shop", shopId: String(shop.shop.id) } } as any);
    const brand = await makeBrand();
    await applyBusinessCheckout({ payment_status: "paid", subscription: "sub_b2", metadata: { kind: "brand", brandId: String(brand.brand.id), plan: "partner" } } as any);
    setStripeForTests(null);

    const after = await revenue(a);
    const added = PLANS.club.amountCents + Math.round(PLANS.pro.annualCents / 12) + SHOP_PLANS.pro.amountCents + BRAND_PLANS.partner.amountCents;
    expect(after.mrr.now - before.mrr.now).toBe(added);
    expect(after.mrr.paying - before.mrr.paying).toBe(4);
    expect(after.mrr.arr).toBe(after.mrr.now * 12);
    expect(after.cards.find((c: { key: string }) => c.key === "mrr").value).toBe(after.mrr.now);
    expect(after.source).toBe("plan-log");
    // Plan mix and subject split both add up to MRR.
    expect(after.planMix.reduce((s: number, p: { mrrCents: number }) => s + p.mrrCents, 0)).toBe(after.mrr.now);
    expect(after.bySubject.reduce((s: number, p: { mrrCents: number }) => s + p.mrrCents, 0)).toBe(after.mrr.now);
    // Upgrades list names who and the MRR delta, with a customer link id.
    const up = after.upgrades.find((u: { name: string }) => u.name === shop.shop.name);
    expect(up).toMatchObject({ fromPlan: "Shop", toPlan: "Shop Pro", mrrDeltaCents: SHOP_PLANS.pro.amountCents, customerId: shop.user.id });

    // Roll-forward identity in every bucket and over the range.
    for (const b of after.movements.buckets) expect(b.start + b.new + b.reactivation + b.expansion - b.contraction - b.churn).toBe(b.end);
    const t = after.movements.total;
    expect(t.balanced).toBe(true);
    expect(t.start + t.new + t.reactivation + t.expansion - t.contraction - t.churn).toBe(t.end);
    expect(t.end).toBe(after.mrr.now);
  });

  it("classifies new, expansion, contraction, churn and reactivation per Stripe's roll-forward", () => {
    const d = (day: number) => new Date(Date.UTC(2026, 0, day));
    let id = 1;
    const ev = (subjectId: number, toPlan: string, mrrCents: number, at: Date): FactPlanEvent => ({
      id: id++, subjectType: "user", subjectId, userId: subjectId, fromPlan: "x", toPlan, mrrCents, interval: "month", source: "stripe", at,
    });
    const f = {
      planEvents: [
        ev(1, "pro", 699, d(1)), // A: paying before the window, expands inside
        ev(1, "club", 1299, d(15)),
        ev(2, "club", 1299, d(1)), // B: contracts
        ev(2, "pro", 699, d(12)),
        ev(3, "pro", 699, d(1)), // C: churns
        ev(3, "free", 0, d(11)),
        ev(4, "pro", 699, d(12)), // D: new
        ev(5, "pro", 699, d(2)), // E: churned before, reactivates
        ev(5, "free", 0, d(5)),
        ev(5, "pro", 699, d(20)),
        ev(6, "pro", 699, d(12)), // F: joins and leaves inside the window
        ev(6, "free", 0, d(14)),
      ],
    } as unknown as Facts;
    const m = movementsBetween(f, d(10), d(25));
    expect(m).toEqual({ start: 699 + 1299 + 699, new: 699, expansion: 600, reactivation: 699, contraction: 600, churn: 699, end: 1299 + 699 + 699 + 699 });
    expect(rollsForward(m)).toBe(true);
    // Churned (C, F) ÷ (paying at start A, B, C + new D, E, F).
    expect(subscriberChurn(f, d(10), d(25))).toMatchObject({ activeStart: 3, added: 3, churned: 2 });
    expect(subscriberChurn(f, d(10), d(25)).rate).toBeCloseTo((2 / 6) * 100, 6);
  });
});

describe("Stripe reconciliation", () => {
  it("compares plan-log MRR with Stripe and flags a mismatched subject, leaking no Stripe ids or card details", async () => {
    await getApp();
    const a = await admin();
    fakeStripe();
    const good = await signUp();
    await verifyPlayer(good, "club", "month");
    const shop = await makeShop({ name: "Mismatch Strings" });
    await applyBusinessCheckout({ payment_status: "paid", subscription: "sub_m", metadata: { kind: "shop", shopId: String(shop.shop.id) } } as any);

    const sub = (id: string, metadata: Record<string, string>, unit_amount: number, interval = "month", status = "active") => ({
      id,
      object: "subscription",
      status,
      customer: "cus_SECRET",
      default_payment_method: { id: "pm_SECRET", card: { brand: "visa", last4: "4242", exp_month: 1, exp_year: 2030 } },
      metadata,
      items: { data: [{ id: "si_1", quantity: 1, price: { id: "price_1", unit_amount, recurring: { interval, interval_count: 1, usage_type: "licensed" } } }] },
    });
    fakeStripe({
      subscriptions: {
        list: () => ({
          data: [
            sub("sub_A", { userId: String(good.user.id) }, PLANS.club.amountCents),
            sub("sub_B", { kind: "shop", shopId: String(shop.shop.id) }, 2900), // log says $39
            sub("sub_C", { userId: "999999" }, 999, "month", "canceled"), // excluded from MRR
          ],
        }),
      },
    });
    const body = await revenue(a);
    expect(body.source).toBe("stripe");
    const rec = body.reconciliation;
    expect(rec.status).toBe("mismatch");
    expect(rec.stripeMrrCents).toBe(PLANS.club.amountCents + 2900);
    expect(rec.stripeActive).toBe(2);
    const flagged = rec.mismatches.find((m: { name: string }) => m.name === "Mismatch Strings");
    expect(flagged).toMatchObject({ logMrrCents: SHOP_PLANS.pro.amountCents, stripeMrrCents: 2900, logPlan: "Shop Pro", stripePlan: "Shop Pro" });
    expect(rec.mismatches.some((m: { stripeMrrCents: number; logMrrCents: number }) => m.stripeMrrCents === PLANS.club.amountCents && m.logMrrCents === PLANS.club.amountCents)).toBe(false);

    const json = JSON.stringify(body);
    for (const bad of ["cus_", "sub_", "pm_", "pi_", "ch_", "last4", "4242", "passwordHash", "SECRET"]) expect(json).not.toContain(bad);

    // Stripe errors degrade to the plan log with a generic message.
    fakeStripe({ subscriptions: { list: () => Promise.reject(new Error("No such customer: cus_SECRET")) } });
    const down = await revenue(a);
    expect(down.source).toBe("plan-log");
    expect(down.reconciliation.status).toBe("error");
    expect(JSON.stringify(down)).not.toContain("cus_");
  });
});

describe("revenue access", () => {
  it("is admin-only", async () => {
    const app = await getApp();
    expect((await request(app).get("/api/admin/cc/revenue")).status).toBe(401);
    const p = await signUp();
    expect((await p.agent.get("/api/admin/cc/revenue")).status).toBe(403);
  });
});
