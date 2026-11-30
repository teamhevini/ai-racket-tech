import { describe, expect, it } from "vitest";
import { and, eq, gte } from "drizzle-orm";
import { getApp, makeShop, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { bookings, shops, users } from "../shared/schema";
import { invalidateFacts } from "../server/admin/facts";
import { cmgr, monthsBefore } from "../server/admin/investors";

async function admin() {
  const a = await signUp();
  await storage.updateUser(a.user.id, { isAdmin: true });
  return a;
}
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

describe("growth math", () => {
  it("computes CMGR as (end/start)^(1/n) − 1 over monthly steps", () => {
    expect(cmgr(100, 121, 2)).toBeCloseTo(10, 6);
    expect(cmgr(10_000, 50_000, 5)).toBeCloseTo(37.97, 2);
    expect(cmgr(200, 100, 1)).toBeCloseTo(-50, 6);
    expect(cmgr(0, 500, 3)).toBeNull();
  });
  it("steps back whole calendar months, clamping the day", () => {
    expect(monthsBefore(new Date("2026-03-31T12:00:00Z"), 1).toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(monthsBefore(new Date("2026-01-15T00:00:00Z"), 3).toISOString()).toBe("2025-10-15T00:00:00.000Z");
  });
});

describe("investors page", () => {
  it("reports cohorts, liquidity and headline numbers that match the database", async () => {
    await getApp();
    const a = await admin();
    const owner = await makeShop({ name: "Liquidity Strings" });
    const players = await Promise.all([signUp(), signUp(), signUp(), signUp()]);
    const ids: number[] = [];
    for (const p of players) {
      const res = await p.agent.post(`/api/shops/${owner.shop.slug}/bookings`).send({ racketLabel: "Pure Aero", mains: "Poly", tensionMains: 52, dropOffAt: tomorrow() });
      expect(res.status).toBe(201);
      ids.push(res.body.id);
    }
    // collected, accepted, declined, still requested → fill = 2 of 3 decided.
    await db.update(bookings).set({ status: "collected", priceCents: 3500 }).where(eq(bookings.id, ids[0]));
    await db.update(bookings).set({ status: "accepted" }).where(eq(bookings.id, ids[1]));
    await db.update(bookings).set({ status: "declined" }).where(eq(bookings.id, ids[2]));

    invalidateFacts();
    const res = await a.agent.get("/api/admin/cc/investors?range=7d");
    expect(res.status).toBe(200);
    const d = res.body;
    expect(d.series).toHaveLength(12);
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    // Headline totals reconcile with direct counts.
    const customers = await db.select({ id: users.id }).from(users).where(eq(users.isAdmin, false));
    expect(d.headline.totalAccounts).toBe(customers.length);
    expect(d.series[11].accounts).toBe(customers.length);
    expect(d.headline.arrCents).toBe(d.headline.mrrCents * 12);

    // Cohort: everyone who signed up this month was active in month 0.
    const thisMonth = await db.select({ id: users.id }).from(users).where(and(eq(users.isAdmin, false), gte(users.createdAt, monthStart)));
    const cohort = d.cohorts[d.cohorts.length - 1];
    expect(cohort.t).toBe(monthStart.toISOString().slice(0, 10));
    expect(cohort.size).toBe(thisMonth.length);
    expect(cohort.values[0]).toBe(100);

    // Liquidity this month.
    const allShops = await db.select({ id: shops.id }).from(shops);
    const allBookings = await db.select().from(bookings);
    const l = d.series[11].liquidity;
    const app = allBookings.filter((b) => b.source !== "walk-in");
    const decided = app.filter((b) => b.status !== "requested");
    const filled = app.filter((b) => ["accepted", "in_progress", "ready", "collected"].includes(b.status));
    expect(l.appBookings).toBe(app.length);
    expect(l.fillRate).toBeCloseTo((filled.length / decided.length) * 100, 6);
    expect(l.gmvCents).toBe(allBookings.filter((b) => b.status === "collected").reduce((s, b) => s + (b.priceCents ?? 0), 0));
    expect(l.gmvCents).toBeGreaterThanOrEqual(3500);
    expect(l.utilisation).toBeCloseTo((new Set(allBookings.map((b) => b.shopId)).size / allShops.length) * 100, 6);
    expect(l.activePlayers).toBeGreaterThanOrEqual(4);
    expect(l.playersPerShop).toBeCloseTo(l.activePlayers / l.activeShops, 6);
    expect(l.bookingRate).toBeCloseTo((app.length / l.activePlayers) * 100, 6);
    // This file's only shop: fill is exactly 2 of 3.
    if (allShops.length === 1) expect(l.fillRate).toBeCloseTo(66.67, 1);
  });

  it("exports a CSV with headers", async () => {
    await getApp();
    const a = await admin();
    const res = await a.agent.get("/api/admin/cc/investors.csv");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toContain("attachment");
    const lines = res.text.trim().split(/\r\n/);
    expect(lines[0]).toMatch(/^Month,Total accounts,New player,/);
    expect(lines[0]).toContain("Fill rate %");
    expect(lines).toHaveLength(13);
  });

  it("is admin-only", async () => {
    const app = await getApp();
    const p = await signUp();
    for (const path of ["/api/admin/cc/investors", "/api/admin/cc/investors.csv"]) {
      expect((await request(app).get(path)).status).toBe(401);
      expect((await p.agent.get(path)).status).toBe(403);
    }
  });
});
