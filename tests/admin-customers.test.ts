import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, makeBrand, makeShop, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { brands, recommendationRuns, shops, users } from "../shared/schema";
import { invalidateFacts } from "../server/admin/facts";

async function admin() {
  const a = await signUp();
  await storage.updateUser(a.user.id, { isAdmin: true });
  return a;
}

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();
const SECRET = /passwordHash|password_hash|\$2[aby]\$|cus_|sub_/;

/** Direct DB counts by account type, the same rule facts uses: shop owner > brand owner > player. */
async function dbCounts() {
  const u = await db.select({ id: users.id, isAdmin: users.isAdmin }).from(users);
  const s = new Set((await db.select({ o: shops.ownerUserId }).from(shops)).map((x) => x.o));
  const b = new Map((await db.select({ o: brands.ownerUserId, kind: brands.kind }).from(brands)).filter((x) => x.o).map((x) => [x.o!, x.kind]));
  const out = { player: 0, stringer: 0, string_brand: 0, racket_brand: 0, retailer: 0 } as Record<string, number>;
  for (const x of u) {
    if (x.isAdmin) continue;
    const k = s.has(x.id) ? "stringer" : b.has(x.id) ? (b.get(x.id) === "retailer" ? "retailer" : b.get(x.id) === "racket" ? "racket_brand" : "string_brand") : "player";
    out[k]++;
  }
  return out;
}

describe("admin customers", () => {
  it("counts reconcile with the database, filters work, and nothing sensitive leaks", async () => {
    const a = await admin();
    const p1 = await signUp();
    await signUp({ tier: "pro" });
    const shop = await makeShop({ name: "Reconcile Strings" });
    await makeBrand({ kind: "string" });
    await makeBrand({ kind: "racket" });
    await makeBrand({ kind: "retailer", plan: "insights" });
    // A fake Stripe id on a real row must never surface.
    await db.update(users).set({ stripeCustomerId: "cus_TESTLEAK", stripeSubscriptionId: "sub_TESTLEAK" }).where(eq(users.id, p1.user.id));
    invalidateFacts();

    const res = await a.agent.get("/api/admin/cc/customers?range=all&pageSize=200");
    expect(res.status).toBe(200);
    const expected = await dbCounts();
    for (const t of res.body.types) expect(t.total).toBe(expected[t.type]);
    const totalExpected = Object.values(expected).reduce((x, y) => x + y, 0);
    expect(res.body.totals.all).toBe(totalExpected);
    expect(res.body.matched).toBe(totalExpected);
    // Admins are left out unless asked for.
    expect(res.body.rows.find((r: { id: number }) => r.id === a.user.id)).toBeUndefined();
    const withAdmins = await a.agent.get("/api/admin/cc/customers?range=all&admins=1&pageSize=200&sort=newest");
    expect(withAdmins.body.matched).toBe(totalExpected + (await db.select({ id: users.id }).from(users).where(eq(users.isAdmin, true))).length);

    // Type filters.
    const st = await a.agent.get("/api/admin/cc/customers?range=all&type=stringer&pageSize=200");
    expect(st.body.matched).toBe(expected.stringer);
    const row = st.body.rows.find((r: { id: number }) => r.id === shop.user.id);
    expect(row).toMatchObject({ accountType: "stringer", businessName: "Reconcile Strings", hasPassword: true });
    const biz = await a.agent.get("/api/admin/cc/customers?range=all&type=business&pageSize=200");
    expect(biz.body.matched).toBe(totalExpected - expected.player);
    expect(biz.body.rows.every((r: { accountType: string }) => r.accountType !== "player")).toBe(true);

    // Search, plan and sort.
    const search = await a.agent.get(`/api/admin/cc/customers?range=all&q=${encodeURIComponent(shop.email)}`);
    expect(search.body.rows.map((r: { id: number }) => r.id)).toEqual([shop.user.id]);
    const paid = await a.agent.get("/api/admin/cc/customers?range=all&plan=paid&pageSize=200");
    expect(paid.body.rows.length).toBeGreaterThanOrEqual(2);
    expect(paid.body.rows.every((r: { plan: string }) => r.plan !== "free")).toBe(true);
    const insights = await a.agent.get("/api/admin/cc/customers?range=all&plan=brand:insights&pageSize=200");
    expect(insights.body.rows.every((r: { planKey: string }) => r.planKey === "brand:insights")).toBe(true);
    const oldest = await a.agent.get("/api/admin/cc/customers?range=all&sort=oldest&pageSize=5");
    const ts = oldest.body.rows.map((r: { createdAt: string }) => r.createdAt);
    expect([...ts].sort()).toEqual(ts);

    // In-range filter: everything here signed up today, so today's range finds the newcomers.
    const today = await a.agent.get("/api/admin/cc/customers?range=today&inRange=1&pageSize=200");
    expect(today.body.rows.find((r: { id: number }) => r.id === p1.user.id)).toBeTruthy();
    expect(today.body.matched).toBe(today.body.totals.inRange);

    // Paging.
    const p = await a.agent.get("/api/admin/cc/customers?range=all&pageSize=2&page=2");
    expect(p.body.rows.length).toBeLessThanOrEqual(2);
    expect(p.body.page).toBe(2);

    const csv = await a.agent.get("/api/admin/cc/customers.csv?range=all&type=stringer");
    expect(csv.status).toBe(200);
    expect(csv.headers["content-disposition"]).toMatch(/attachment/);
    expect(csv.text).toContain("Reconcile Strings");
    expect(csv.text.trim().split("\r\n").length).toBe(expected.stringer + 1);

    const all = await a.agent.get("/api/admin/cc/customers.csv?range=all&admins=1");
    for (const body of [JSON.stringify(res.body), JSON.stringify(withAdmins.body), all.text]) expect(body).not.toMatch(SECRET);
  });

  it("shows an account's timeline with what they did", async () => {
    const a = await admin();
    const shop = await makeShop({ name: "Timeline Strings" });
    const p = await signUp();
    const racket = (await p.agent.post("/api/bag/rackets").send({ nickname: "Timeline Stick", brand: "Wilson", model: "Blade 98" })).body;
    const booked = await p.agent.post(`/api/shops/${shop.shop.slug}/bookings`).send({ savedRacketId: racket.id, dropOffAt: tomorrow() });
    expect(booked.status).toBe(201);
    await db.insert(recommendationRuns).values({ userId: p.user.id, racketLabel: "Wilson Blade 98", inputsJson: {}, outputJson: {}, confidence: "high" });
    invalidateFacts();

    const res = await a.agent.get(`/api/admin/cc/customers/${p.user.id}`);
    expect(res.status).toBe(200);
    const kinds = res.body.timeline.map((x: { kind: string }) => x.kind);
    expect(kinds).toEqual(expect.arrayContaining(["signup", "racket", "booking", "recommendation"]));
    expect(res.body.timeline.find((x: { kind: string }) => x.kind === "booking").title).toContain("Timeline Strings");
    expect(res.body.timeline.find((x: { kind: string }) => x.kind === "racket").title).toContain("Timeline Stick");
    const times = res.body.timeline.map((x: { at: string }) => x.at);
    expect([...times].sort().reverse()).toEqual(times);
    expect(res.body.usage).toMatchObject({ rackets: 1, bookingsMade: 1, recommendations: 1 });
    expect(res.body.profile).toMatchObject({ id: p.user.id, hasPassword: true, accountType: "player" });

    const owner = await a.agent.get(`/api/admin/cc/customers/${shop.user.id}`);
    expect(owner.body.shop).toMatchObject({ name: "Timeline Strings", bookings: 1 });
    expect(owner.body.timeline.map((x: { kind: string }) => x.kind)).toContain("booking_received");
    for (const b of [res.body, owner.body]) expect(JSON.stringify(b)).not.toMatch(SECRET);

    expect((await a.agent.get("/api/admin/cc/customers/99999999")).status).toBe(404);
    expect((await a.agent.get("/api/admin/cc/customers/abc")).status).toBe(404);
  });

  it("is admin-only on every endpoint", async () => {
    const app = await getApp();
    const player = await signUp();
    for (const path of ["/api/admin/cc/customers", "/api/admin/cc/customers.csv", `/api/admin/cc/customers/${player.user.id}`]) {
      expect((await request(app).get(path)).status).toBe(401);
      expect((await player.agent.get(path)).status).toBe(403);
    }
  });
});
