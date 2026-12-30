import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, makeShop, request, signUp } from "./helpers";
import { db } from "../server/db";
import { bookings, strings } from "../shared/schema";

async function anyString() {
  await getApp();
  const [s] = await db.select().from(strings).where(eq(strings.model, "Hyper-G"));
  return s;
}

type ShopAgent = Awaited<ReturnType<typeof makeShop>>["agent"];

async function walkIn(agent: ShopAgent, body: Record<string, unknown>) {
  const w = await agent.post("/api/shop/walk-ins").send({ customerName: "Pat Jones", customerPhone: "555 010 2000", racketLabel: "Head Speed", tensionMains: 54, ...body });
  if (w.status !== 201) throw new Error(`walk-in failed: ${w.status} ${JSON.stringify(w.body)}`);
  return w.body as { id: number; claimCode: string };
}

async function finish(agent: ShopAgent, id: number) {
  await agent.post(`/api/shop/bookings/${id}/status`).send({ status: "in_progress" });
  await agent.post(`/api/shop/bookings/${id}/status`).send({ status: "ready" });
}

describe("walk-in customers add their racket to 10IS", () => {
  it("the stringer gets a link; the customer claims it and the racket, history and shop land in their bag", async () => {
    const s = await anyString();
    const owner = await makeShop();
    // An earlier visit with the same racket, from before the customer had 10IS.
    const first = await walkIn(owner.agent, { stringId: s.id, tensionMains: 52 });
    await finish(owner.agent, first.id);
    const w = await walkIn(owner.agent, { stringId: s.id, customerEmail: "pat@example.com" });
    expect(w.claimCode).toMatch(/^[\w-]{12}$/);
    await finish(owner.agent, w.id);

    const detail = (await owner.agent.get(`/api/shop/bookings/${w.id}`)).body;
    expect(detail.claim.claimed).toBe(false);
    expect(detail.claim.url).toContain(`/r/${w.claimCode}`);
    expect(detail.claim.message).toContain("Hi Pat");
    expect((await owner.agent.get("/api/shop/me")).body.growth.notLinked).toBe(2);

    // Public view: first name and setup only, never contact details.
    const app = await getApp();
    const pub = (await request(app).get(`/api/claim/${w.claimCode}`)).body;
    expect(pub).toMatchObject({ firstName: "Pat", racketLabel: "Head Speed", tensionMains: 54, claimed: false, shop: { name: owner.shop.name } });
    expect(pub.strungAt).toBeTruthy();
    expect(JSON.stringify(pub)).not.toContain("pat@example.com");
    expect(JSON.stringify(pub)).not.toContain("555");
    expect((await request(app).get("/api/claim/nope")).status).toBe(404);
    expect((await request(app).post(`/api/claim/${w.claimCode}`).send({})).status).toBe(401);

    // The stringer can't claim their own job.
    expect((await owner.agent.post(`/api/claim/${w.claimCode}`).send({})).status).toBe(400);

    const pat = await signUp();
    const claim = await pat.agent.post(`/api/claim/${w.claimCode}`).send({ hoursPerWeek: 4 });
    expect(claim.status).toBe(201);
    expect(claim.body.jobs).toBe(2);
    // Opening it again is harmless; someone else can't take it.
    expect((await pat.agent.post(`/api/claim/${w.claimCode}`).send({})).body.racketId).toBe(claim.body.racketId);
    expect((await (await signUp()).agent.post(`/api/claim/${w.claimCode}`).send({})).status).toBe(409);
    expect((await pat.agent.get(`/api/claim/${w.claimCode}`)).body).toMatchObject({ claimed: true, mine: true, racketId: claim.body.racketId });

    const racket = (await pat.agent.get(`/api/bag/rackets/${claim.body.racketId}`)).body;
    expect(racket.racket.nickname).toBe("Head Speed");
    expect(racket.racket.hoursPerWeek).toBe(4);
    expect(racket.totalJobs).toBe(2);
    expect(racket.history.map((j: { tensionMains: number }) => j.tensionMains)).toEqual([54, 52]); // newest first

    // Next restring goes back to the same shop.
    const suggest = (await pat.agent.get(`/api/bookings/suggest?racketId=${claim.body.racketId}`)).body;
    expect(suggest.shop.slug).toBe(owner.shop.slug);
    expect(suggest.prefill.tensionMains).toBe(54);

    const after = (await owner.agent.get(`/api/shop/bookings/${w.id}`)).body;
    expect(after.claim).toEqual({ claimed: true, url: null, message: null });
    const me = (await owner.agent.get("/api/shop/me")).body;
    expect(me.growth).toMatchObject({ linkedCustomers: 1, notLinked: 0 });
    // Claimed walk-ins don't use up the free plan's online bookings.
    expect(me.usage.bookingsThisMonth).toBe(0);

    // A reminder-driven booking shows up in the shop's numbers.
    const booked = await pat.agent
      .post(`/api/shops/${owner.shop.slug}/bookings`)
      .send({ savedRacketId: claim.body.racketId, dropOffAt: new Date(Date.now() + 86_400_000).toISOString(), source: "reminder" });
    expect(booked.status).toBe(201);
    expect((await owner.agent.get("/api/shop/me")).body.growth.remindersThisMonth).toBe(1);
  });

  it("a racket still on the machine can be claimed; the job joins the bag when it's ready", async () => {
    const owner = await makeShop();
    const w = await walkIn(owner.agent, { customerName: "Sam" });
    const sam = await signUp();
    const claim = await sam.agent.post(`/api/claim/${w.claimCode}`).send({});
    expect(claim.status).toBe(201);
    expect(claim.body.jobs).toBe(0);
    const saved = (await sam.agent.get("/api/stringers/saved")).body;
    expect(saved.map((x: { shopSlug: string }) => x.shopSlug)).toContain(owner.shop.slug);

    await finish(owner.agent, w.id);
    const racket = (await sam.agent.get(`/api/bag/rackets/${claim.body.racketId}`)).body;
    expect(racket.totalJobs).toBe(1);
    // Now it's theirs, they can follow the job like any app booking.
    expect((await sam.agent.get(`/api/bookings/${w.id}`)).status).toBe(200);
  });

  it("doesn't pull in another customer's jobs on a racket with the same name", async () => {
    const owner = await makeShop();
    const other = await walkIn(owner.agent, { customerName: "Alex", customerPhone: "555 999 0000" });
    await finish(owner.agent, other.id);
    const w = await walkIn(owner.agent, {});
    await finish(owner.agent, w.id);
    const pat = await signUp();
    expect((await pat.agent.post(`/api/claim/${w.claimCode}`).send({})).body.jobs).toBe(1);
    const [alex] = await db.select().from(bookings).where(eq(bookings.id, other.id));
    expect(alex.playerUserId).toBeNull();
  });

  it("older walk-ins without a link get one when the job is opened; cancelled jobs have none", async () => {
    const owner = await makeShop();
    const w = await walkIn(owner.agent, {});
    await db.update(bookings).set({ claimCode: null }).where(eq(bookings.id, w.id));
    const d = (await owner.agent.get(`/api/shop/bookings/${w.id}`)).body;
    expect(d.claim.url).toMatch(/\/r\/[\w-]{12}$/);
    const code = d.claim.url.split("/r/")[1];
    expect((await owner.agent.get(`/api/shop/bookings/${w.id}`)).body.claim.url.split("/r/")[1]).toBe(code); // same link every time

    await owner.agent.post(`/api/shop/bookings/${w.id}/status`).send({ status: "cancelled" });
    expect((await owner.agent.get(`/api/shop/bookings/${w.id}`)).body.claim).toBeNull();
    const app = await getApp();
    expect((await request(app).get(`/api/claim/${code}`)).status).toBe(404);
  });

  it("rejects a malformed customer email", async () => {
    const owner = await makeShop();
    const r = await owner.agent.post("/api/shop/walk-ins").send({ customerName: "Pat", racketLabel: "x", customerEmail: "not-an-email" });
    expect(r.status).toBe(400);
  });
});
