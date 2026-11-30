import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getApp, makeShop, request, signUp, storage } from "./helpers";
import { invalidateFacts } from "../server/admin/facts";
import { db } from "../server/db";
import { activityEvents, brands, shops, users } from "../shared/schema";

let savedKey: string | undefined;
beforeAll(() => {
  savedKey = process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
});
afterAll(() => {
  if (savedKey !== undefined) process.env.GOOGLE_MAPS_API_KEY = savedKey;
});

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();
let ip = 0;
const fromIp = () => `10.88.${(ip >> 8) & 255}.${ip++ & 255}`;

type Row = { key: string; city: string | null; state: string | null; zip: string | null; players: number; newPlayers: number; shops: number; bookings: number; searches: number; signups: number; fips?: string };
const SUMMED = ["players", "newPlayers", "newPlayersPrev", "shops", "bookings", "bookingsPrev", "searches", "searchesPrev", "signups", "paying"] as const;

describe("admin markets", () => {
  it("is admin only", async () => {
    const app = await getApp();
    expect((await request(app).get("/api/admin/cc/markets")).status).toBe(401);
    const { agent } = await signUp();
    expect((await agent.get("/api/admin/cc/markets")).status).toBe(403);
  });

  it("works with no located data", async () => {
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    invalidateFacts();
    const res = await admin.agent.get("/api/admin/cc/markets?range=all");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.areas)).toBe(true);
    expect(res.body.cards).toHaveLength(5);
  });

  it("counts players, shops, bookings and searches per area and they reconcile", async () => {
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });

    // Three players in Portland, OR; two in Boise, ID (no shop there); one with no location.
    for (let i = 0; i < 3; i++) {
      const p = await signUp();
      expect((await p.agent.patch("/api/account/location").send({ text: "97214" })).status).toBe(200);
    }
    for (let i = 0; i < 2; i++) {
      const p = await signUp();
      expect((await p.agent.patch("/api/account/location").send({ text: "Boise, ID" })).status).toBe(200);
    }
    await signUp();

    // A shop in Portland from its ZIP: state is filled in from the ZIP.
    const s = await makeShop();
    const upd = await s.agent.patch("/api/shop").send({ city: "Portland", zip: "97214" });
    expect(upd.status).toBe(200);
    expect(upd.body).toMatchObject({ city: "Portland", state: "OR", zip: "97214" });

    // A booking at that shop.
    const booker = await signUp();
    await booker.agent.patch("/api/account/location").send({ text: "97214" });
    const racket = (await booker.agent.post("/api/bag/rackets").send({ nickname: "Main" })).body;
    const booked = await booker.agent.post(`/api/shops/${s.shop.slug}/bookings`).send({ savedRacketId: racket.id, dropOffAt: tomorrow() });
    expect(booked.status).toBe(201);

    // Two signed-out searches from Boise.
    const app = await getApp();
    for (let i = 0; i < 2; i++) await request(app).get("/api/stringers/search").query({ query: "Boise, ID" }).set("X-Forwarded-For", fromIp());

    invalidateFacts();
    const res = await admin.agent.get("/api/admin/cc/markets?range=30d&level=city");
    expect(res.status).toBe(200);
    const body = res.body;
    const city = (k: string) => (body.areas as Row[]).find((a) => a.key === k);

    const portland = city("portland|OR")!;
    expect(portland).toMatchObject({ players: 4, newPlayers: 4, shops: 1, bookings: 1, searches: 0 });
    expect(portland.city).toBe("Portland");
    const boise = city("boise|ID")!;
    expect(boise).toMatchObject({ players: 2, shops: 0, searches: 2 });

    // The call list has Boise (demand, no shop) and not Portland.
    const gapKeys = (body.gaps as Array<{ key: string; demand: number; nearestShop: { city: string } | null }>).map((g) => g.key);
    expect(gapKeys).toContain("boise|ID");
    expect(gapKeys).not.toContain("portland|OR");
    const boiseGap = body.gaps.find((g: { key: string }) => g.key === "boise|ID");
    expect(boiseGap.demand).toBe(4);
    expect(boiseGap.nearestShop.city).toBe("Portland");

    // States rollup with FIPS codes for the map.
    const or = (body.states as Row[]).find((x) => x.state === "OR")!;
    expect(or).toMatchObject({ players: 4, shops: 1, fips: "41" });
    expect((body.states as Row[]).find((x) => x.state === "ID")!.fips).toBe("16");
    // City dots carry a centroid.
    expect(body.cities.find((c: Row) => c.key === "portland|OR").lat).toBeCloseTo(45.5, 0);

    // Totals reconcile with the database.
    const [allUsers, allShops, allBrands, allSearches] = await Promise.all([
      db.select({ id: users.id, isAdmin: users.isAdmin }).from(users),
      db.select({ ownerUserId: shops.ownerUserId }).from(shops),
      db.select({ ownerUserId: brands.ownerUserId }).from(brands),
      db.select({ kind: activityEvents.kind }).from(activityEvents),
    ]);
    const owners = new Set([...allShops.map((x) => x.ownerUserId), ...allBrands.map((x) => x.ownerUserId)]);
    const dbPlayers = allUsers.filter((u) => !u.isAdmin && !owners.has(u.id)).length;
    expect(body.totals.players).toBe(dbPlayers);
    expect(body.totals.shops).toBe(allShops.length);
    expect(body.totals.searches).toBe(allSearches.filter((a) => a.kind === "stringer_search").length);

    // Areas + unknown = totals, at every level.
    for (const level of ["state", "city", "zip"]) {
      const r = (await admin.agent.get(`/api/admin/cc/markets?range=30d&level=${level}`)).body;
      expect(r.level).toBe(level);
      for (const k of SUMMED) {
        const sum = (r.areas as Array<Record<string, number>>).reduce((n, a) => n + a[k], 0) + r.unknown[k];
        expect(sum, `${level}.${k}`).toBe(r.totals[k]);
      }
      expect(r.totals.players).toBe(dbPlayers);
    }
    const zipLevel = (await admin.agent.get("/api/admin/cc/markets?range=30d&level=zip")).body;
    // Boise was entered as a city, so it has no ZIP: those players sit in "unknown" at ZIP level.
    expect((zipLevel.areas as Row[]).find((a) => a.key === "97214")).toMatchObject({ players: 4, shops: 1, bookings: 1 });

    // Coverage: Portland's 4 players have a local shop; Boise's 2 don't.
    expect(body.coverage.playersCovered).toBe(4);
    expect(body.coverage.playersUncovered).toBe(2);

    // No private fields.
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/passwordHash|cus_|sub_|pm_|@example\.com/);
  });
});
