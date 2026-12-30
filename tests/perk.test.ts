import { afterEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { fakeStore, getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { discountCodes, users, type User } from "../shared/schema";
import { setStripeForTests } from "../server/routes/billing";
import { backfillBilling, perkView, reconcileMemberCodes, syncMemberPerks } from "../server/perk";
import { runMemberCodeEmails, runWelcomeSeries } from "../server/email/program";
import { memberPerkUnlocksAt } from "../shared/perk";
import { HEVINI_PERK, LIFETIME, MEMBER_PERK_SHORT, PLANS, perkPaymentsNeeded } from "../shared/tiers";
import type { OutgoingEmail } from "../server/email/send";

const DAY = 86_400_000;
const everyone = () => true;

afterEach(() => {
  setStripeForTests(null);
  delete process.env.STRIPE_WEBHOOK_SECRET;
});

async function memberCodes(userId: number) {
  return db.select().from(discountCodes).where(and(eq(discountCodes.userId, userId), eq(discountCodes.kind, "member")));
}
const activeCode = async (userId: number) => (await memberCodes(userId)).find((c) => ["pending", "live", "failed"].includes(c.status));
const fresh = async (id: number) => (await storage.getUserById(id)) as User;

/** Pay for a plan through the real checkout-verify route, with Stripe faked. */
async function pay(
  agent: ReturnType<typeof request.agent>,
  userId: number,
  o: { tier: "pro" | "club"; interval?: "month" | "year"; lifetime?: boolean; sub?: string; created?: number; subStatus?: string },
) {
  setStripeForTests({
    subscriptions: { retrieve: async (id: string) => ({ id, status: o.subStatus ?? "active" }), cancel: async (id: string) => ({ id, status: "canceled" }) },
    checkout: {
      sessions: {
        retrieve: async () => ({
          id: `cs_${o.sub ?? "x"}`,
          created: o.created ?? Math.floor(Date.now() / 1000),
          payment_status: "paid",
          customer: `cus_${userId}`,
          subscription: o.lifetime ? null : (o.sub ?? `sub_${userId}`),
          client_reference_id: String(userId),
          metadata: { userId: String(userId), tier: o.tier, ...(o.lifetime ? { lifetime: "1" } : { interval: o.interval ?? "year" }) },
        }),
      },
    },
  } as any);
  return agent.post("/api/checkout/verify").send({ session_id: "cs_test" });
}

/** Stripe telling us a subscription ended. */
async function cancelWebhook(userId: number, sub: string) {
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  setStripeForTests({
    webhooks: {
      constructEvent: () => ({ type: "customer.subscription.deleted", data: { object: { id: sub, status: "canceled", customer: `cus_${userId}`, metadata: { userId: String(userId) } } } }),
    },
  } as any);
  const app = await getApp();
  return request(app).post("/api/webhooks/stripe").set("stripe-signature", "t=1,v1=x").set("Content-Type", "application/json").send("{}");
}

function inbox() {
  const sent: OutgoingEmail[] = [];
  return { sent, send: async (e: OutgoingEmail) => (sent.push(e), { id: `re_${sent.length}` }) };
}

describe("Hevini member perk: the numbers", () => {
  it("is on both paid plans, and bigger than the free welcome code", () => {
    expect(PLANS.pro.features[0]).toBe(MEMBER_PERK_SHORT);
    expect(PLANS.club.features).toContain(MEMBER_PERK_SHORT);
    expect(HEVINI_PERK.member.amount).toBeGreaterThan(HEVINI_PERK.welcome.amount);
  });

  it("no single order can cost more than the plan has paid when the perk switches on", () => {
    const cap = HEVINI_PERK.member.amount * 100;
    // Yearly: first payment covers it.
    expect(PLANS.pro.annualCents).toBeGreaterThanOrEqual(cap);
    expect(PLANS.club.annualCents).toBeGreaterThanOrEqual(cap);
    expect(LIFETIME.amountCents).toBeGreaterThanOrEqual(cap);
    // Monthly: unlocks only once enough months are paid.
    for (const plan of ["pro", "club"] as const) {
      expect(perkPaymentsNeeded(plan) * PLANS[plan].amountCents).toBeGreaterThanOrEqual(cap);
      expect((perkPaymentsNeeded(plan) - 1) * PLANS[plan].amountCents).toBeLessThan(cap);
    }
    expect(perkPaymentsNeeded("pro")).toBe(3);
    expect(perkPaymentsNeeded("club")).toBe(2);
    // Fixed dollars with a minimum order: at most 20% off, even on the smallest qualifying order.
    expect(HEVINI_PERK.member.amount / HEVINI_PERK.member.minOrder).toBeLessThanOrEqual(0.2);
    expect(HEVINI_PERK.welcome.amount / HEVINI_PERK.welcome.minOrder).toBeLessThanOrEqual(0.2);
  });

  it("monthly unlock dates follow Stripe's calendar months", () => {
    const base = { stripeSubscriptionId: "sub_1", planInterval: "month", createdAt: null } as const;
    expect(memberPerkUnlocksAt({ ...base, tier: "pro", paidSince: new Date("2026-01-31T10:00:00Z") })!.toISOString()).toBe("2026-03-31T10:00:00.000Z");
    expect(memberPerkUnlocksAt({ ...base, tier: "club", paidSince: new Date("2026-01-31T10:00:00Z") })!.toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(memberPerkUnlocksAt({ ...base, tier: "free", paidSince: null })).toBeNull();
  });
});

describe("Hevini member perk: gaining and losing it", () => {
  it("a yearly Pro member gets a live code straight after paying, and sees it on their account", async () => {
    const { agent, user } = await signUp();
    const store = fakeStore();
    const res = await pay(agent, user.id, { tier: "pro", interval: "year" });
    expect(res.status).toBe(200);
    expect(res.body.perk.member).toBe(true);
    expect((await fresh(user.id)).planInterval).toBe("year");

    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    const code = await activeCode(user.id);
    expect(code?.status).toBe("live");
    expect(code!.code).toMatch(/^10IS-MEMBER-[A-HJ-NP-Z2-9]{6}$/);
    expect(store.works(code!.code)).toBe(true);

    const view = await perkView(await fresh(user.id), new Date(), { store: true });
    expect(view).toMatchObject({ state: "live", code: code!.code, member: true, ended: false });
    expect(view.href).toContain(`/discount/${code!.code}`);

    // The account page gets the same thing.
    const profile = await agent.get("/api/account/profile");
    expect(profile.body.perk.member).toBe(true);
    expect(["live", "store-closed", "setting-up"]).toContain(profile.body.perk.state);
  });

  it("cancelling stops the code working; resubscribing gives a new one and the old one stays dead", async () => {
    const { agent, user } = await signUp();
    const store = fakeStore();
    await pay(agent, user.id, { tier: "pro", interval: "year", sub: `sub_a${user.id}` });
    await syncMemberPerks({ store, waitMs: 0 });
    const first = (await activeCode(user.id))!;
    expect(store.works(first.code)).toBe(true);

    expect((await cancelWebhook(user.id, `sub_a${user.id}`)).status).toBe(200);
    const after = await fresh(user.id);
    expect(after.tier).toBe("free");
    expect(after.planInterval).toBeNull();
    await syncMemberPerks({ store, waitMs: 0 });
    expect(store.works(first.code)).toBe(false);
    expect((await memberCodes(user.id)).find((c) => c.id === first.id)?.status).toBe("revoked");
    const ended = await perkView(after, new Date(), { store: true });
    expect(ended).toMatchObject({ state: "none", member: false, code: null, ended: true });

    // Back again: a brand-new code, live, and the old one still refused.
    await pay(agent, user.id, { tier: "pro", interval: "year", sub: `sub_b${user.id}` });
    await syncMemberPerks({ store, waitMs: 0 });
    const second = (await activeCode(user.id))!;
    expect(second.code).not.toBe(first.code);
    expect(second.status).toBe("live");
    expect(store.works(second.code)).toBe(true);
    expect(store.works(first.code)).toBe(false);
  });

  it("the regular safety-net run also catches a plan that ended without a webhook", async () => {
    const { user } = await signUp({ tier: "club" });
    const store = fakeStore();
    await syncMemberPerks({ store, waitMs: 0 });
    const code = (await activeCode(user.id))!;
    expect(store.works(code.code)).toBe(true);
    await storage.setUserTier(user.id, "free");
    await syncMemberPerks({ store, waitMs: 0 });
    expect(store.works(code.code)).toBe(false);
  });

  it("a deleted account's code stops working too", async () => {
    const { user } = await signUp({ tier: "pro" });
    const store = fakeStore();
    await syncMemberPerks({ store, waitMs: 0 });
    const code = (await activeCode(user.id))!;
    await storage.deleteUser(user.id);
    await syncMemberPerks({ store, waitMs: 0 });
    expect(store.works(code.code)).toBe(false);
    const [row] = await db.select().from(discountCodes).where(eq(discountCodes.id, code.id));
    expect(row.status).toBe("revoked");
    expect(row.userId).toBeNull();
  });

  it("monthly Pro unlocks on the 3rd payment, monthly Club on the 2nd", async () => {
    const t0 = new Date("2026-12-02T12:00:00Z");
    const pro = await signUp();
    const club = await signUp();
    await db.update(users).set({ tier: "pro", planInterval: "month", paidSince: t0, stripeSubscriptionId: "sub_m1" }).where(eq(users.id, pro.user.id));
    await db.update(users).set({ tier: "club", planInterval: "month", paidSince: t0, stripeSubscriptionId: "sub_m2" }).where(eq(users.id, club.user.id));
    const store = fakeStore();
    const ids = [pro.user.id, club.user.id];

    await syncMemberPerks({ store, waitMs: 0, userIds: ids, now: new Date(t0.getTime() + DAY) });
    expect(await activeCode(pro.user.id)).toBeUndefined();
    expect(await activeCode(club.user.id)).toBeUndefined();
    const locked = await perkView(await fresh(pro.user.id), new Date(t0.getTime() + DAY), { store: true });
    expect(locked.state).toBe("unlocks");
    expect(locked.unlocksAt).toBe("2027-02-02T12:00:00.000Z");

    const month2 = new Date("2027-01-02T12:00:00Z");
    await syncMemberPerks({ store, waitMs: 0, userIds: ids, now: month2 });
    expect(await activeCode(pro.user.id)).toBeUndefined();
    expect((await activeCode(club.user.id))?.status).toBe("live");

    const month3 = new Date("2027-02-02T12:00:00Z");
    await syncMemberPerks({ store, waitMs: 0, userIds: ids, now: month3 });
    expect((await activeCode(pro.user.id))?.status).toBe("live");
  });

  it("Lifetime buyers and early $4.99 founders are members from day one", async () => {
    const lifetime = await signUp();
    const res = await pay(lifetime.agent, lifetime.user.id, { tier: "pro", lifetime: true });
    expect(res.status).toBe(200);
    expect((await fresh(lifetime.user.id)).planInterval).toBe("once");
    // An early founder: Pro with no subscription and no recorded interval (from v1).
    const founder = await signUp({ tier: "pro" });
    const store = fakeStore();
    await syncMemberPerks({ store, waitMs: 0, userIds: [lifetime.user.id, founder.user.id] });
    expect((await activeCode(lifetime.user.id))?.status).toBe("live");
    expect((await activeCode(founder.user.id))?.status).toBe("live");
  });

  it("moving from Pro to Club keeps the same code and the original start date", async () => {
    const { agent, user } = await signUp();
    const store = fakeStore();
    await pay(agent, user.id, { tier: "pro", interval: "month", sub: `sub_p${user.id}` });
    const startedAt = (await fresh(user.id)).paidSince!;
    await db.update(users).set({ paidSince: new Date(startedAt.getTime() - 70 * DAY) }).where(eq(users.id, user.id));
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    const code = (await activeCode(user.id))!;
    await pay(agent, user.id, { tier: "club", interval: "year", sub: `sub_c${user.id}` });
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    expect((await activeCode(user.id))!.code).toBe(code.code);
    expect(await fresh(user.id)).toMatchObject({ tier: "club", stripeSubscriptionId: `sub_c${user.id}` });
    expect((await fresh(user.id)).paidSince!.getTime()).toBe(startedAt.getTime() - 70 * DAY);
  });

  it("one code per person, even when runs overlap; every code is different", async () => {
    const a = await signUp({ tier: "pro" });
    const b = await signUp({ tier: "club" });
    await Promise.all([reconcileMemberCodes(), reconcileMemberCodes(), reconcileMemberCodes({ userIds: [a.user.id] })]);
    const all = await db.select().from(discountCodes).where(eq(discountCodes.kind, "member"));
    for (const id of [a.user.id, b.user.id]) {
      expect(all.filter((c) => c.userId === id && ["pending", "live", "failed"].includes(c.status))).toHaveLength(1);
    }
    expect(new Set(all.map((c) => c.code)).size).toBe(all.length);
    // A free account never gets one.
    const free = await signUp();
    await reconcileMemberCodes({ userIds: [free.user.id] });
    expect(await activeCode(free.user.id)).toBeUndefined();
  });

  it("swaps a code for a new one after a year, so a leaked code can't run forever", async () => {
    const { user } = await signUp({ tier: "pro" });
    const store = fakeStore();
    const t0 = new Date();
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id], now: t0 });
    const old = (await activeCode(user.id))!;
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id], now: new Date(t0.getTime() + 366 * DAY) });
    const next = (await activeCode(user.id))!;
    expect(next.code).not.toBe(old.code);
    expect(store.works(next.code)).toBe(true);
    expect(store.works(old.code)).toBe(false);
  });

  it("before hevini.com takes codes, members see that it starts when the shop opens", async () => {
    const { user } = await signUp({ tier: "pro" });
    await syncMemberPerks({ store: null, userIds: [user.id] });
    const code = (await activeCode(user.id))!;
    expect(code.status).toBe("pending");
    expect((await perkView(await fresh(user.id), new Date(), { store: false })).state).toBe("store-closed");
    // Cancelling before it ever reached Shopify just retires it.
    await storage.setUserTier(user.id, "free");
    await syncMemberPerks({ store: null, userIds: [user.id] });
    expect((await memberCodes(user.id))[0].status).toBe("revoked");
  });

  it("a receipt for a subscription that has already ended doesn't switch the plan back on", async () => {
    const { agent, user } = await signUp();
    const res = await pay(agent, user.id, { tier: "pro", subStatus: "canceled" });
    expect(res.status).toBe(402);
    expect((await fresh(user.id)).tier).toBe("free");
    expect(await activeCode(user.id)).toBeUndefined();
  });

  it("pauses the code while a payment is failing, and gives a fresh one once it's paid", async () => {
    const { agent, user } = await signUp();
    const sub = `sub_pd${user.id}`;
    await pay(agent, user.id, { tier: "pro", interval: "year", sub });
    const store = fakeStore();
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    const first = (await activeCode(user.id))!;

    const status = async (s: string) => {
      process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
      setStripeForTests({ webhooks: { constructEvent: () => ({ type: "customer.subscription.updated", data: { object: { id: sub, status: s, customer: `cus_${user.id}`, metadata: { userId: String(user.id) } } } }) } } as any);
      const app = await getApp();
      expect((await request(app).post("/api/webhooks/stripe").set("stripe-signature", "x").set("Content-Type", "application/json").send("{}")).status).toBe(200);
    };
    await status("past_due");
    expect((await fresh(user.id)).tier).toBe("pro");
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    expect(store.works(first.code)).toBe(false);
    expect((await perkView(await fresh(user.id), new Date(), { store: true })).state).toBe("payment-issue");

    await status("active");
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    const next = (await activeCode(user.id))!;
    expect(next.code).not.toBe(first.code);
    expect(store.works(next.code)).toBe(true);
  });

  it("an older subscriber with no billing details waits until Stripe fills them in", async () => {
    const { user } = await signUp();
    await db.update(users).set({ tier: "pro", stripeSubscriptionId: `sub_old${user.id}`, planInterval: null, paidSince: null }).where(eq(users.id, user.id));
    const store = fakeStore();
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    expect(await activeCode(user.id)).toBeUndefined();
    expect((await perkView(await fresh(user.id), new Date(), { store: true })).state).toBe("unlocks");

    // Stripe says: monthly, started last week. Not unlocked yet.
    const weekAgo = Math.floor((Date.now() - 7 * DAY) / 1000);
    const stripe = { subscriptions: { retrieve: async () => ({ status: "active", start_date: weekAgo, items: { data: [{ price: { recurring: { interval: "month" } } }] } }) } } as any;
    expect(await backfillBilling(stripe)).toBeGreaterThanOrEqual(1);
    const u = await fresh(user.id);
    expect(u.planInterval).toBe("month");
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    expect(await activeCode(user.id)).toBeUndefined();
    // A yearly subscriber is unlocked straight away.
    await db.update(users).set({ planInterval: null }).where(eq(users.id, user.id));
    const yearly = { subscriptions: { retrieve: async () => ({ status: "active", start_date: weekAgo, items: { data: [{ price: { recurring: { interval: "year" } } }] } }) } } as any;
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id], stripe: yearly });
    expect((await activeCode(user.id))?.status).toBe("live");
  });

  it("overlapping syncs push each code once and keep its Shopify id, so it can always be deleted", async () => {
    const { user } = await signUp({ tier: "pro" });
    const store = fakeStore();
    let adds = 0;
    const counting = { ...store, add: async (k: "welcome" | "member", c: string[]) => (adds += c.filter((x) => x.startsWith("10IS-MEMBER-")).length, store.add(k, c)) };
    await reconcileMemberCodes({ userIds: [user.id] });
    await Promise.all([syncMemberPerks({ store: counting, waitMs: 0 }), syncMemberPerks({ store: counting, waitMs: 0 }), syncMemberPerks({ store: counting, waitMs: 0 })]);
    const code = (await activeCode(user.id))!;
    expect(code.status).toBe("live");
    expect(code.shopifyId).toBeTruthy();
    expect(adds).toBe(1);
    await storage.setUserTier(user.id, "free");
    await syncMemberPerks({ store: counting, waitMs: 0 });
    expect(store.works(code.code)).toBe(false);
  });

  it("a code that can't reach Shopify shows as delayed, not 'under a minute' forever", async () => {
    const { user } = await signUp({ tier: "pro" });
    const t0 = new Date();
    const broken = { ...fakeStore(), add: async () => { throw new Error("Shopify 500"); } };
    await syncMemberPerks({ store: broken as any, waitMs: 0, userIds: [user.id], now: t0 });
    expect((await activeCode(user.id))?.status).toBe("failed");
    expect((await perkView(await fresh(user.id), new Date(t0.getTime() + 60_000), { store: true })).state).toBe("delayed");
  });

  it("an old payment link opened after cancelling doesn't switch the plan (or the code) back on", async () => {
    const { agent, user } = await signUp();
    const res = await pay(agent, user.id, { tier: "pro", created: Math.floor(Date.now() / 1000) - 5 * 86_400 });
    expect(res.status).toBe(402);
    expect((await fresh(user.id)).tier).toBe("free");
  });
});

describe("Hevini member perk in email", () => {
  it("emails a member their code once, when it goes live", async () => {
    const { user } = await signUp({ tier: "pro" });
    const store = fakeStore();
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    const code = (await activeCode(user.id))!;
    const box = inbox();
    await runMemberCodeEmails({ send: box.send, deliverable: everyone });
    await runMemberCodeEmails({ send: box.send, deliverable: everyone });
    const mine = box.sent.filter((e) => e.to === user.email);
    expect(mine).toHaveLength(1);
    expect(mine[0].subject).toContain("$20 off every order of $100+");
    expect(mine[0].html).toContain(code.code);
    expect(mine[0].text).toContain(`hevini.com/discount/${code.code}`);
    expect(mine[0].text).toContain("stops working if your plan ends");
  });

  it("a member's welcome email shows the member code; a free sign-up gets the welcome code and hears about Pro", async () => {
    const store = fakeStore();
    // Welcome emails only go to people who ticked the sign-up box.
    const member = await signUp({ tier: "pro", emailMarketing: true });
    const free = await signUp({ emailMarketing: true });
    await syncMemberPerks({ store, waitMs: 0, userIds: [member.user.id] });
    const box = inbox();
    const now = new Date(Math.max(member.user.createdAt!.getTime(), free.user.createdAt!.getTime()) + 60_000);
    await runWelcomeSeries({ send: box.send, now, store, deliverable: everyone, codeWaitMs: 0 });

    const forMember = box.sent.find((e) => e.to === member.email)!;
    const memberCode = (await activeCode(member.user.id))!;
    expect(forMember.html).toContain(memberCode.code);
    expect(forMember.text).toContain("$20 OFF EVERY ORDER OF $100+");
    expect(forMember.text.toLowerCase()).not.toContain("off your first order");

    const forFree = box.sent.find((e) => e.to === free.email)!;
    const [welcome] = await db.select().from(discountCodes).where(and(eq(discountCodes.userId, free.user.id), eq(discountCodes.kind, "welcome")));
    expect(welcome.status).toBe("live");
    expect(forFree.text).toContain(welcome.code);
    expect(forFree.text).toContain("$10 off your first order".toUpperCase());
    expect(forFree.text).toContain("Pro and Club members get $20 off every Hevini order of $100 or more");
    expect(forFree.text).not.toContain("10IS-MEMBER-");
  });

  it("a monthly member still waiting for the perk isn't sold Pro in their welcome email", async () => {
    const store = fakeStore();
    const { user, email } = await signUp({ emailMarketing: true });
    await db.update(users).set({ tier: "pro", planInterval: "month", paidSince: new Date(), stripeSubscriptionId: `sub_w${user.id}` }).where(eq(users.id, user.id));
    await syncMemberPerks({ store, waitMs: 0, userIds: [user.id] });
    expect(await activeCode(user.id)).toBeUndefined();
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(user.createdAt!.getTime() + 60_000), store, deliverable: everyone, codeWaitMs: 0 });
    const mail = box.sent.find((e) => e.to === email)!;
    expect(mail).toBeDefined();
    expect(mail.text).not.toContain("Pro and Club members get");
  });

  it("the weekly email reminds members of their code, and tells free members what Pro gets them", async () => {
    const { previewEmails } = await import("../server/email/previews");
    const all = new Map(previewEmails().map((p) => [p.id, p.email]));
    expect(all.get("player-weekly-member")!.text).toContain("10IS-MEMBER-P3RT9W");
    expect(all.get("player-weekly-member")!.text).not.toContain("Pro members get");
    expect(all.get("player-weekly")!.text).toContain("Pro members get $20 off every Hevini order of $100 or more");
    expect(all.get("stringer-weekly")!.text).toContain("Pro members get");
    expect(all.get("member-code")!.text).toContain("10IS-MEMBER-P3RT9W");
  });
});
