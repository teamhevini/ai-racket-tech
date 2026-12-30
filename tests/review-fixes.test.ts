import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { getApp, makeShop, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { bookings, emailSends, planEvents, recommendationRuns, stringJobs } from "../shared/schema";
import { setStripeForTests } from "../server/routes/billing";
import { setSenderForTests, undoToken, unsubscribeToken, type MailMessage } from "../server/email";
import { recentlyMailed } from "../server/email/ledger";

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

const outbox: MailMessage[] = [];
beforeAll(async () => {
  await getApp();
  setSenderForTests(async (m) => {
    outbox.push(m);
  });
});
afterAll(() => setSenderForTests(null));
afterEach(() => setStripeForTests(null));

describe("billing", () => {
  it("a Pro checkout finished after moving to Club keeps the Club subscription and cancels the Pro one", async () => {
    const p = await signUp();
    await storage.updateUser(p.user.id, { tier: "club", stripeSubscriptionId: "sub_club", planInterval: "month", paidSince: new Date() });
    const subs: Record<string, string> = { sub_club: "active", sub_stray_pro: "active" };
    const cancelled = fakeStripe(
      { payment_status: "paid", mode: "subscription", customer: "cus_c", subscription: "sub_stray_pro", created: Math.floor(Date.now() / 1000), metadata: { userId: String(p.user.id), tier: "pro", interval: "month" } },
      subs,
    );
    const res = await p.agent.post("/api/checkout/verify").send({ session_id: "cs_stray" });
    expect(res.status).toBe(200);
    expect(res.body.tier).toBe("club");
    expect(cancelled).toEqual(["sub_stray_pro"]);
    const u = (await storage.getUserById(p.user.id))!;
    expect(u.tier).toBe("club");
    expect(u.stripeSubscriptionId).toBe("sub_club");
  });

  it("verify and webhook arriving together log the upgrade once", async () => {
    const p = await signUp();
    // Hold every request at Stripe's subscription lookup until all three are there, so they all read
    // the user as free before any of them writes: the overlap a real verify + webhook pair has.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let waiting = 0;
    const session = { payment_status: "paid", mode: "subscription", customer: "cus_r", subscription: "sub_r", created: Math.floor(Date.now() / 1000), metadata: { userId: String(p.user.id), tier: "pro", interval: "year" } };
    setStripeForTests({
      checkout: { sessions: { retrieve: async () => session } },
      subscriptions: {
        retrieve: async (id: string) => {
          if (++waiting === 3) release();
          await gate;
          return { id, status: "active" };
        },
        cancel: async (id: string) => ({ id, status: "canceled" }),
      },
    } as any);
    const results = await Promise.all([1, 2, 3].map(() => p.agent.post("/api/checkout/verify").send({ session_id: "cs_r" })));
    for (const r of results) expect(r.status).toBe(200);
    const events = await db.select().from(planEvents).where(and(eq(planEvents.subjectType, "user"), eq(planEvents.subjectId, p.user.id)));
    expect(events).toHaveLength(1);
    expect((await storage.getUserById(p.user.id))!.tier).toBe("pro");
  });

  it("two different checkouts landing together leave one subscription running", async () => {
    const p = await signUp();
    const sessionFor = (id: string) => ({ payment_status: "paid", mode: "subscription", customer: "cus_t", subscription: id === "cs_pro" ? "sub_t_pro" : "sub_t_club", created: Math.floor(Date.now() / 1000), metadata: { userId: String(p.user.id), tier: id === "cs_pro" ? "pro" : "club", interval: "month" } });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let waiting = 0;
    const live = new Set(["sub_t_pro", "sub_t_club"]);
    setStripeForTests({
      checkout: { sessions: { retrieve: async (id: string) => sessionFor(id) } },
      subscriptions: {
        retrieve: async (id: string) => {
          if (++waiting === 2) release();
          await gate;
          return { id, status: live.has(id) ? "active" : "canceled" };
        },
        cancel: async (id: string) => (live.delete(id), { id, status: "canceled" }),
      },
    } as any);
    await Promise.all(["cs_pro", "cs_club"].map((session_id) => p.agent.post("/api/checkout/verify").send({ session_id })));
    const u = (await storage.getUserById(p.user.id))!;
    expect(u.tier).toBe("club");
    expect(u.stripeSubscriptionId).toBe("sub_t_club");
    expect([...live]).toEqual(["sub_t_club"]);
  });
});

describe("lifetime and failed cancellations", () => {
  const month = (userId: number, tier: string, sub: string) => ({ payment_status: "paid", mode: "subscription", customer: "cus_x", subscription: sub, metadata: { userId: String(userId), tier, interval: "month" } });
  const life = (userId: number) => ({ payment_status: "paid", mode: "payment", customer: "cus_x", subscription: null, metadata: { userId: String(userId), tier: "pro", lifetime: "1" } });
  const logFor = (id: number) => db.select().from(planEvents).where(and(eq(planEvents.subjectType, "user"), eq(planEvents.subjectId, id))).orderBy(planEvents.id);
  const ended = async (sub: string, userId: number) => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    setStripeForTests({ webhooks: { constructEvent: () => ({ type: "customer.subscription.deleted", data: { object: { id: sub, status: "canceled", customer: "cus_x", metadata: { userId: String(userId) } } } }) } } as any);
    expect((await request(await getApp()).post("/api/webhooks/stripe").send({})).status).toBe(200);
  };

  it("Lifetime after Pro monthly stops the monthly bill, is logged once and survives the monthly ending", async () => {
    const p = await signUp();
    const session: Record<string, any> = month(p.user.id, "pro", "sub_m");
    const cancelled = fakeStripe(session, { sub_m: "active" });
    const verify = () => p.agent.post("/api/checkout/verify").send({ session_id: "cs" });
    await verify();
    Object.assign(session, life(p.user.id));
    await verify();
    await verify();
    expect(cancelled).toEqual(["sub_m"]);
    expect((await logFor(p.user.id)).map((e) => [e.interval, e.mrrCents > 0])).toEqual([["month", true], ["lifetime", false]]);
    await ended("sub_m", p.user.id);
    expect(await storage.getUserById(p.user.id)).toMatchObject({ tier: "pro", planInterval: "once", stripeSubscriptionId: null });
  });

  it("Lifetime bought while on Club is kept for when Club ends", async () => {
    const p = await signUp();
    const session: Record<string, any> = month(p.user.id, "club", "sub_c");
    fakeStripe(session, { sub_c: "active" });
    const verify = () => p.agent.post("/api/checkout/verify").send({ session_id: "cs" });
    await verify();
    Object.assign(session, life(p.user.id));
    expect((await verify()).body.tier).toBe("club");
    const log = await logFor(p.user.id);
    expect(log).toHaveLength(2);
    expect(log[1]).toMatchObject({ interval: "lifetime", mrrCents: log[0].mrrCents });
    await ended("sub_c", p.user.id);
    expect(await storage.getUserById(p.user.id)).toMatchObject({ tier: "pro", planInterval: "once", stripeSubscriptionId: null });
  });

  it("a stray Pro subscription after Lifetime is cancelled", async () => {
    const p = await signUp();
    const session: Record<string, any> = life(p.user.id);
    const cancelled = fakeStripe(session, { sub_s: "active" });
    const verify = () => p.agent.post("/api/checkout/verify").send({ session_id: "cs" });
    await verify();
    Object.assign(session, month(p.user.id, "pro", "sub_s"));
    await verify();
    expect(cancelled).toEqual(["sub_s"]);
    expect(await storage.getUserById(p.user.id)).toMatchObject({ tier: "pro", planInterval: "once", stripeSubscriptionId: null });
  });

  it("when Stripe can't cancel the old subscription, the change is undone and works on the next try", async () => {
    const p = await signUp();
    await storage.updateUser(p.user.id, { tier: "pro", stripeSubscriptionId: "sub_old", planInterval: "month", paidSince: new Date() });
    let down = true;
    const cancelled: string[] = [];
    setStripeForTests({
      checkout: { sessions: { retrieve: async () => month(p.user.id, "club", "sub_new") } },
      subscriptions: {
        retrieve: async (id: string) => ({ id, status: "active" }),
        cancel: async (id: string) => {
          if (down) throw Object.assign(new Error("timeout"), { type: "StripeConnectionError" });
          cancelled.push(id);
          return { id };
        },
      },
    } as any);
    const verify = () => p.agent.post("/api/checkout/verify").send({ session_id: "cs" });
    expect((await verify()).status).toBe(502); // the webhook gets this too, so Stripe sends it again
    expect(await storage.getUserById(p.user.id)).toMatchObject({ tier: "pro", stripeSubscriptionId: "sub_old", planInterval: "month" });
    expect(await logFor(p.user.id)).toHaveLength(0);
    down = false;
    expect((await verify()).status).toBe(200);
    expect(cancelled).toEqual(["sub_old"]);
    expect(await storage.getUserById(p.user.id)).toMatchObject({ tier: "club", stripeSubscriptionId: "sub_new" });
  });
});

describe("shop jobs", () => {
  // The in-memory database runs these requests one after another, so this guards the behaviour
  // rather than reproducing the race; the conditional update in the route is what holds under load.
  it("two 'ready' taps add the job to the player's bag once", async () => {
    const owner = await makeShop();
    const p = await signUp();
    const racket = (await p.agent.post("/api/bag/rackets").send({ nickname: "Match", brand: "Babolat", model: "Pure Aero" })).body;
    const booked = (await p.agent.post(`/api/shops/${owner.shop.slug}/bookings`).send({ savedRacketId: racket.id, dropOffAt: new Date(Date.now() + 86_400_000).toISOString() })).body;
    for (const status of ["accepted", "in_progress"]) await owner.agent.post(`/api/shop/bookings/${booked.id}/status`).send({ status });

    const taps = await Promise.all([1, 2].map(() => owner.agent.post(`/api/shop/bookings/${booked.id}/status`).send({ status: "ready" })));
    expect(taps.map((t) => t.status).sort()).toEqual([200, 409]);
    expect(await db.select().from(stringJobs).where(eq(stringJobs.bookingId, booked.id))).toHaveLength(1);
    const [row] = await db.select().from(bookings).where(eq(bookings.id, booked.id));
    expect(row.stringJobId).toBeTruthy();
    expect(row.statusLog.filter((l) => l.status === "ready")).toHaveLength(1);
  });

  it("a job whose bag entry can't be saved goes back, so Ready can be tapped again", async () => {
    const owner = await makeShop();
    const p = await signUp();
    const racket = (await p.agent.post("/api/bag/rackets").send({ nickname: "Spare", brand: "Babolat", model: "Pure Aero" })).body;
    const booked = (await p.agent.post(`/api/shops/${owner.shop.slug}/bookings`).send({ savedRacketId: racket.id, dropOffAt: new Date(Date.now() + 86_400_000).toISOString() })).body;
    for (const status of ["accepted", "in_progress"]) await owner.agent.post(`/api/shop/bookings/${booked.id}/status`).send({ status });

    const ready = () => owner.agent.post(`/api/shop/bookings/${booked.id}/status`).send({ status: "ready" });
    const broken = vi.spyOn(db, "insert").mockImplementationOnce(() => {
      throw new Error("database hiccup");
    });
    expect((await ready()).status).toBe(500);
    broken.mockRestore();
    const [row] = await db.select().from(bookings).where(eq(bookings.id, booked.id));
    expect(row.status).toBe("in_progress");
    expect((await ready()).status).toBe(200);
    expect(await db.select().from(stringJobs).where(eq(stringJobs.bookingId, booked.id))).toHaveLength(1);
  });

  it("walk-in emails go through the app's sender and skip addresses that unsubscribed from everything", async () => {
    const owner = await makeShop();
    const fresh = `walkin-${Date.now()}@clubmail.co`;
    const optedOut = `walkout-${Date.now()}@clubmail.co`;
    const app = await getApp();
    await request(app).post("/api/email/unsubscribe").send({ token: unsubscribeToken(optedOut), category: "all" });

    const before = outbox.length;
    for (const customerEmail of [fresh, optedOut]) {
      const r = await owner.agent.post("/api/shop/walk-ins").send({ customerName: "Pat Jones", racketLabel: "Head Speed", customerEmail });
      expect(r.status).toBe(201);
    }
    const sent = outbox.slice(before).map((m) => m.to);
    expect(sent).toEqual([fresh]);
  });
});

describe("email", () => {
  it("an opening-day code email counts towards the one-a-day limit", async () => {
    const p = await signUp();
    const now = new Date();
    await db.insert(emailSends).values({ userId: p.user.id, kind: "welcome-code", template: "welcome-code", dedupeKey: `welcome-code/${p.user.id}/TEST`, status: "sent", attempts: 1, createdAt: now, updatedAt: now, sentAt: now });
    expect((await recentlyMailed([p.user.id], new Date(now.getTime() - 60_000))).has(p.user.id)).toBe(true);
  });

  it("the link alone can't turn mail back on; the page that turned it off can undo, and only what was on", async () => {
    const app = await getApp();
    const { user, email } = await signUp({ emailMarketing: true });
    await storage.updateUser(user.id, { reminderEnabled: false });
    const token = unsubscribeToken(email);
    const post = (path: string, body: object) => request(app).post(`/api/email/${path}`).send({ token, ...body });

    const off = await post("unsubscribe", { category: "all" });
    expect(off.body.canResubscribe).toEqual({ marketing: true, reminders: false });

    // Someone else holding the old link: no undo, and unsubscribing again first doesn't give them one that works.
    expect((await post("resubscribe", { category: "marketing" })).status).toBe(403);
    const second = await post("unsubscribe", { category: "all" });
    expect(second.body.canResubscribe).toEqual({ marketing: false, reminders: false });
    expect((await post("resubscribe", { category: "all", undo: second.body.undo })).status).toBe(403);
    // Expired, and issued for another address.
    expect((await post("resubscribe", { category: "all", undo: undoToken(email, { marketing: true, reminders: true }, Date.now() - 2 * 3_600_000) })).status).toBe(403);
    expect((await post("resubscribe", { category: "all", undo: undoToken("other@clubmail.co", { marketing: true, reminders: true }) })).status).toBe(403);
    expect((await storage.getUserById(user.id))!.emailMarketing).toBe(false);

    // The page that did it: marketing comes back, reminders (never on) stay off.
    expect((await post("resubscribe", { category: "all", undo: off.body.undo })).status).toBe(200);
    expect(await storage.getUserById(user.id)).toMatchObject({ emailMarketing: true, reminderEnabled: false, unsubscribedAt: null });
  });
});

describe("string finder", () => {
  it("the saved result remembers when the AI didn't answer, so the page can say so", async () => {
    const app = await getApp();
    const run = await request(app).post("/api/recommend").send({ racketId: null, level: "intermediate" });
    expect(run.body.fallback).toBe(true); // no AI key in tests
    expect((await request(app).get(`/api/recommendation-runs/${run.body.runId}`)).body.fallback).toBe(true);
    await db.update(recommendationRuns).set({ fallback: false }).where(eq(recommendationRuns.id, run.body.runId));
    expect((await request(app).get(`/api/recommendation-runs/${run.body.runId}`)).body.fallback).toBe(false);
  });
});
