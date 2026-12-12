import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { getApp, makeShop, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { bookings, emailEvents, emailSends, planEvents, recommendationRuns, stringJobs } from "../shared/schema";
import { setStripeForTests } from "../server/routes/billing";
import { setSenderForTests, unsubscribeToken, type MailMessage } from "../server/email";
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

  it("an old unsubscribe link can't turn marketing back on; a fresh one can undo", async () => {
    const app = await getApp();
    const { user, email } = await signUp({ emailMarketing: true });
    const token = unsubscribeToken(email);
    // Unsubscribed a while ago.
    await request(app).post("/api/email/unsubscribe").send({ token, category: "marketing" });
    await db.update(emailEvents).set({ createdAt: new Date(Date.now() - 2 * 3_600_000) }).where(and(eq(emailEvents.email, email), eq(emailEvents.kind, "unsubscribe")));

    const status = await request(app).get(`/api/email/unsubscribe?token=${encodeURIComponent(token)}`);
    expect(status.body.canResubscribe).toBe(false);
    const late = await request(app).post("/api/email/resubscribe").send({ token, category: "marketing" });
    expect(late.status).toBe(403);
    expect((await storage.getUserById(user.id))!.emailMarketing).toBe(false);

    // Unsubscribing again just now: the same page can undo it.
    const off = await request(app).post("/api/email/unsubscribe").send({ token, category: "all" });
    expect(off.body.canResubscribe).toBe(true);
    const undo = await request(app).post("/api/email/resubscribe").send({ token, category: "all" });
    expect(undo.status).toBe(200);
    expect((await storage.getUserById(user.id))!.unsubscribedAt).toBeNull();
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
