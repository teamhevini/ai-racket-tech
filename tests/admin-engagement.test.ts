import { beforeAll, describe, expect, it } from "vitest";
import { and, gte, isNotNull, lt, ne, sql } from "drizzle-orm";
import { getApp, makeShop, request, signUp, storage } from "./helpers";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "../server/db";
import { activityEvents, bookings, emailEvents, recommendationRuns, savedRackets } from "../shared/schema";
import { invalidateFacts } from "../server/admin/facts";
import { resolveRange } from "../shared/admin-range";

type Agent = Awaited<ReturnType<typeof signUp>>["agent"];
let admin: Agent;
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY);

const card = (cards: Array<{ key: string; value: number; prev: number | null }>, key: string) => cards.find((c) => c.key === key)!;

beforeAll(async () => {
  await getApp();
  const a = await signUp();
  await storage.updateUser(a.user.id, { isAdmin: true });
  admin = a.agent;

  const { shop } = await makeShop();
  const player = await signUp();
  const base = { shopId: shop.id, customerName: "Test", racketLabel: "Pure Aero", dueAt: ago(0) };
  const log = (...steps: Array<[string, number]>) => steps.map(([status, d]) => ({ status, at: ago(d).toISOString() })) as never;
  await db.insert(bookings).values([
    { ...base, playerUserId: player.user.id, status: "collected", priceCents: 3000, source: "app", dropOffAt: ago(5), createdAt: ago(5), statusLog: log(["requested", 5], ["collected", 3]) },
    { ...base, playerUserId: player.user.id, status: "accepted", priceCents: 2500, source: "reminder", dropOffAt: ago(4), createdAt: ago(4) },
    { ...base, playerUserId: player.user.id, status: "cancelled", source: "app", dropOffAt: ago(3), createdAt: ago(3) },
    { ...base, playerUserId: player.user.id, status: "requested", source: "profile", dropOffAt: ago(2), createdAt: ago(2) },
    { ...base, playerUserId: null, status: "collected", priceCents: 2000, source: "walk-in", dropOffAt: ago(2), createdAt: ago(2), statusLog: log(["collected", 1]) },
    // Previous period
    { ...base, playerUserId: player.user.id, status: "collected", priceCents: 4000, source: "app", dropOffAt: ago(40), createdAt: ago(40), statusLog: log(["collected", 39]) },
  ]);
  const run = { inputsJson: {}, outputJson: {} };
  await db.insert(recommendationRuns).values([
    { ...run, userId: player.user.id, confidence: "high", createdAt: ago(1) },
    { ...run, userId: player.user.id, confidence: "medium", createdAt: ago(2) },
    { ...run, userId: null, sessionId: "anon", confidence: "estimated", createdAt: ago(3) },
  ]);
  await db.insert(activityEvents).values([
    { userId: player.user.id, kind: "stringer_search", city: "Austin", state: "TX", createdAt: ago(1) },
    { userId: null, kind: "stringer_search", city: "Austin", state: "TX", createdAt: ago(2) },
  ]);
  await db.insert(savedRackets).values({ userId: player.user.id, nickname: "Main", createdAt: ago(2) });
  await db.insert(emailEvents).values({ email: player.email, userId: player.user.id, kind: "sent", category: "reminders", source: "reminder-job", createdAt: ago(1) });
  invalidateFacts();
});

describe("admin engagement", () => {
  it("is admin-only", async () => {
    const app = await getApp();
    expect((await request(app).get("/api/admin/cc/engagement")).status).toBe(401);
    const { agent } = await signUp();
    expect((await agent.get("/api/admin/cc/engagement")).status).toBe(403);
  });

  it("reconciles with direct database counts", async () => {
    const res = await admin.get("/api/admin/cc/engagement?range=30d");
    expect(res.status).toBe(200);
    const d = res.body;
    const { from, to, prevFrom, prevTo } = resolveRange({ range: "30d" });
    const inR = (col: AnyPgColumn, a: Date, b: Date) => and(gte(col, a), lt(col, b));
    const count = async (q: Promise<Array<{ n: number }>>) => Number((await q)[0].n);

    const appBookings = await count(db.select({ n: sql<number>`count(*)` }).from(bookings).where(and(ne(bookings.source, "walk-in"), inR(bookings.createdAt, from, to))));
    const appPrev = await count(db.select({ n: sql<number>`count(*)` }).from(bookings).where(and(ne(bookings.source, "walk-in"), inR(bookings.createdAt, prevFrom, prevTo))));
    expect(card(d.bookings.cards, "app").value).toBe(appBookings);
    expect(card(d.bookings.cards, "app").prev).toBe(appPrev);
    expect(appBookings).toBe(4);
    expect(card(d.bookings.cards, "walkins").value).toBe(1);

    // Funnel: 4 requested, 2 accepted-or-later, 1 collected; 1 cancelled.
    expect(d.bookings.funnel.map((s: { value: number }) => s.value)).toEqual([4, 2, 1, 1, 1]);
    expect(d.bookings.exits.find((e: { key: string }) => e.key === "cancelled").value).toBe(1);
    expect(card(d.bookings.cards, "fill").value).toBe(50);
    expect(card(d.bookings.cards, "cancel").value).toBe(25);
    // GMV: collected in range (app $30 + walk-in $20).
    expect(card(d.bookings.cards, "gmv").value).toBe(5000);
    expect(card(d.bookings.cards, "gmv").prev).toBe(4000);
    expect(card(d.bookings.cards, "ticket").value).toBe(2500);
    expect(card(d.bookings.cards, "turnaround").value).toBe(2);
    const src = Object.fromEntries(d.bookings.sources.map((s: { key: string; value: number }) => [s.key, s.value]));
    expect(src).toMatchObject({ app: 2, reminder: 1, profile: 1, "walk-in": 1, sample: 0 });

    const runs = await count(db.select({ n: sql<number>`count(*)` }).from(recommendationRuns).where(inR(recommendationRuns.createdAt, from, to)));
    expect(card(d.recommendations.cards, "runs").value).toBe(runs);
    const signed = await count(db.select({ n: sql<number>`count(*)` }).from(recommendationRuns).where(and(isNotNull(recommendationRuns.userId), inR(recommendationRuns.createdAt, from, to))));
    expect(card(d.recommendations.cards, "signedIn").value).toBe(signed);
    expect(card(d.recommendations.cards, "anonymous").value).toBe(runs - signed);
    const conf = Object.fromEntries(d.recommendations.confidence.map((c: { key: string; value: number }) => [c.key, c.value]));
    expect(conf).toEqual({ high: 1, medium: 1, estimated: 1 });

    expect(card(d.searches.cards, "searches").value).toBe(2);
    expect(card(d.searches.cards, "signedShare").value).toBe(50);
    expect(card(d.rackets.cards, "new").value).toBe(1);
    expect(card(d.reminders.cards, "sent").value).toBe(1);

    // Stickiness numbers are internally consistent.
    const s = Object.fromEntries(d.stickiness.cards.map((c: { key: string; value: number }) => [c.key, c.value]));
    expect(s.mau).toBeGreaterThanOrEqual(s.wau);
    expect(s.mau).toBeGreaterThan(0);
    expect(s.stickiness).toBeCloseTo(Math.round((s.dau / s.mau) * 1000) / 10, 1);
    expect(d.stickiness.series.length).toBeGreaterThan(20);
  });

  it("never exposes payment or password fields", async () => {
    const res = await admin.get("/api/admin/cc/engagement?range=all");
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|stripe|cus_|sub_|pm_/);
  });
});
