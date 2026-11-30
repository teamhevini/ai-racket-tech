import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeBrand, makeShop, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { brands, bookings, shops } from "../shared/schema";
import { setStripeForTests } from "../server/routes/billing";

/** A fake Stripe with a table of subscription states and a log of cancellations. */
function fakeStripe(session: Record<string, any>, subs: Record<string, string>) {
  const cancelled: string[] = [];
  setStripeForTests({
    checkout: { sessions: { retrieve: async () => session } },
    subscriptions: {
      retrieve: async (id: string) => ({ id, status: subs[id] ?? "canceled" }),
      cancel: async (id: string) => {
        cancelled.push(id);
        subs[id] = "canceled";
        return { id, status: "canceled" };
      },
    },
  } as any);
  return cancelled;
}

afterEach(() => setStripeForTests(null));

describe("checkout sessions can't be replayed", () => {
  it("an old player checkout doesn't restore a cancelled plan", async () => {
    const p = await signUp();
    const session = { payment_status: "paid", mode: "subscription", customer: "cus_p", subscription: "sub_old", metadata: { userId: String(p.user.id), tier: "club", interval: "month" } };
    const subs: Record<string, string> = { sub_old: "active" };
    fakeStripe(session, subs);
    expect((await p.agent.post("/api/checkout/verify").send({ session_id: "cs_1" })).status).toBe(200);

    // Cancelled; the webhook drops them to free.
    subs.sub_old = "canceled";
    await storage.updateUser(p.user.id, { tier: "free", stripeSubscriptionId: null });

    const replay = await p.agent.post("/api/checkout/verify").send({ session_id: "cs_1" });
    expect(replay.status).toBe(402);
    expect((await storage.getUserById(p.user.id))!.tier).toBe("free");
  });

  it("an old Shop Pro or brand checkout doesn't restore a cancelled plan", async () => {
    const owner = await makeShop();
    fakeStripe({ payment_status: "paid", mode: "subscription", customer: "cus_s", subscription: "sub_gone", metadata: { kind: "shop", shopId: String(owner.shop.id) } }, {});
    expect((await owner.agent.post("/api/shop/checkout/verify").send({ session_id: "cs_s" })).status).toBe(402);
    expect((await db.select().from(shops).where(eq(shops.id, owner.shop.id)))[0].plan).toBe("free");

    const b = await makeBrand();
    fakeStripe({ payment_status: "paid", mode: "subscription", customer: "cus_b", subscription: "sub_gone", metadata: { kind: "brand", brandId: String(b.brand.id), plan: "insights" } }, {});
    expect((await b.agent.post("/api/brand/checkout/verify").send({ session_id: "cs_b" })).status).toBe(402);
    expect((await db.select().from(brands).where(eq(brands.id, b.brand.id)))[0].plan).toBe("free");
  });

  it("a one-time Lifetime purchase stays valid", async () => {
    const p = await signUp();
    fakeStripe({ payment_status: "paid", mode: "payment", customer: "cus_l", subscription: null, metadata: { userId: String(p.user.id), tier: "pro", lifetime: "1" } }, {});
    expect((await p.agent.post("/api/checkout/verify").send({ session_id: "cs_l" })).status).toBe(200);
    expect((await storage.getUserById(p.user.id))!.tier).toBe("pro");
  });
});

describe("upgrades don't bill twice", () => {
  it("Pro → Club cancels the Pro subscription", async () => {
    const p = await signUp();
    const subs: Record<string, string> = { sub_pro: "active", sub_club: "active" };
    const session = { payment_status: "paid", mode: "subscription", customer: "cus_u", subscription: "sub_pro", metadata: { userId: String(p.user.id), tier: "pro", interval: "month" } };
    const cancelled = fakeStripe(session, subs);
    await p.agent.post("/api/checkout/verify").send({ session_id: "cs_pro" });
    expect(cancelled).toEqual([]);

    Object.assign(session, { subscription: "sub_club", metadata: { userId: String(p.user.id), tier: "club", interval: "month" } });
    expect((await p.agent.post("/api/checkout/verify").send({ session_id: "cs_club" })).status).toBe(200);
    expect(cancelled).toEqual(["sub_pro"]);
    const u = (await storage.getUserById(p.user.id))!;
    expect(u.tier).toBe("club");
    expect(u.stripeSubscriptionId).toBe("sub_club");

    // Verifying the same session again (browser + webhook) cancels nothing more.
    await p.agent.post("/api/checkout/verify").send({ session_id: "cs_club" });
    expect(cancelled).toEqual(["sub_pro"]);
  });

  it("Insights → Partner cancels the Insights subscription", async () => {
    const b = await makeBrand({ kind: "string" });
    const subs: Record<string, string> = { sub_ins: "active", sub_par: "active" };
    const session = { payment_status: "paid", mode: "subscription", customer: "cus_b", subscription: "sub_ins", metadata: { kind: "brand", brandId: String(b.brand.id), plan: "insights" } };
    const cancelled = fakeStripe(session, subs);
    await b.agent.post("/api/brand/checkout/verify").send({ session_id: "cs_i" });
    Object.assign(session, { subscription: "sub_par", metadata: { kind: "brand", brandId: String(b.brand.id), plan: "partner" } });
    const v = await b.agent.post("/api/brand/checkout/verify").send({ session_id: "cs_p" });
    expect(v.body.brand.plan).toBe("partner");
    expect(cancelled).toEqual(["sub_ins"]);
  });
});

describe("deleting an account", () => {
  it("cancels the player's, shop's and brand's subscriptions", async () => {
    const owner = await makeShop();
    await storage.updateUser(owner.user.id, { tier: "pro", stripeSubscriptionId: "sub_player" });
    await db.update(shops).set({ plan: "pro", stripeSubscriptionId: "sub_shop" }).where(eq(shops.id, owner.shop.id));
    await owner.agent.post("/api/brand").send({ name: `Owner Strings ${Date.now()}`, kind: "string" });
    await db.update(brands).set({ plan: "insights", stripeSubscriptionId: "sub_brand" }).where(eq(brands.ownerUserId, owner.user.id));
    const cancelled = fakeStripe({}, { sub_player: "active", sub_shop: "active", sub_brand: "active" });

    const res = await owner.agent.delete("/api/account/delete").send({ confirm: "DELETE" });
    expect(res.status).toBe(200);
    expect(cancelled.sort()).toEqual(["sub_brand", "sub_player", "sub_shop"]);
    expect(await storage.getUserById(owner.user.id)).toBeUndefined();
  });

  it("is refused while the stringer's shop has open bookings", async () => {
    const owner = await makeShop();
    const player = await signUp();
    const booked = await player.agent.post(`/api/shops/${owner.shop.slug}/bookings`).send({ racketLabel: "Blade 98", dropOffAt: new Date().toISOString() });
    expect([200, 201]).toContain(booked.status);
    fakeStripe({}, {});

    const res = await owner.agent.delete("/api/account/delete").send({ confirm: "DELETE" });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/open booking/);
    expect(await storage.getUserById(owner.user.id)).toBeDefined();
    expect((await db.select().from(bookings).where(eq(bookings.shopId, owner.shop.id))).length).toBe(1);
  });
});
