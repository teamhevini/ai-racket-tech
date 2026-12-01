import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { activityEvents } from "../shared/schema";

let savedKey: string | undefined;
beforeAll(() => {
  // Search capture must work even when Google isn't configured.
  savedKey = process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
});
afterAll(() => {
  if (savedKey !== undefined) process.env.GOOGLE_MAPS_API_KEY = savedKey;
});

let ip = 0;
const fromIp = () => `10.77.${(ip >> 8) & 255}.${ip++ & 255}`;

describe("home location", () => {
  it("requires a login", async () => {
    const app = await getApp();
    expect((await request(app).get("/api/account/location")).status).toBe(401);
    expect((await request(app).patch("/api/account/location").send({ text: "97214" })).status).toBe(401);
  });

  it("sets from a ZIP, from City, ST, and clears", async () => {
    const { agent, user } = await signUp();
    expect((await agent.get("/api/account/location")).body).toEqual({ homeCity: null, homeState: null, homeZip: null, locationSource: null });

    const byZip = await agent.patch("/api/account/location").send({ text: "97214" });
    expect(byZip.status).toBe(200);
    expect(byZip.body).toMatchObject({ homeCity: "Portland", homeState: "OR", homeZip: "97214", locationSource: "entered" });
    expect((await agent.get("/api/account/location")).body.homeZip).toBe("97214");

    const byCity = await agent.patch("/api/account/location").send({ text: "Austin, TX" });
    expect(byCity.status).toBe(200);
    expect(byCity.body).toMatchObject({ homeCity: "Austin", homeState: "TX", locationSource: "entered" });

    const [ev] = await db
      .select()
      .from(activityEvents)
      .where(and(eq(activityEvents.userId, user.id), eq(activityEvents.kind, "location_set")))
      .orderBy(desc(activityEvents.id))
      .limit(1);
    expect(ev).toMatchObject({ city: "Austin", state: "TX" });

    const cleared = await agent.patch("/api/account/location").send({ clear: true });
    expect(cleared.status).toBe(200);
    expect(cleared.body).toEqual({ homeCity: null, homeState: null, homeZip: null, locationSource: null });
  });

  it("rejects places it can't find", async () => {
    const { agent } = await signUp();
    const bad = await agent.patch("/api/account/location").send({ text: "Nowhereville Zzzz" });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/ZIP/);
    expect((await agent.patch("/api/account/location").send({ text: "" })).status).toBe(400);
    expect((await agent.patch("/api/account/location").send({})).status).toBe(400);
  });

  it("includes the home area in the data export", async () => {
    const { agent } = await signUp();
    await agent.patch("/api/account/location").send({ text: "97214" });
    const exp = await agent.get("/api/account/export");
    expect(exp.body.homeLocation).toMatchObject({ homeCity: "Portland", homeState: "OR", homeZip: "97214", locationSource: "entered" });
  });
});

describe("stringer search capture", () => {
  const searches = async (where: ReturnType<typeof eq>) =>
    db.select().from(activityEvents).where(and(eq(activityEvents.kind, "stringer_search"), where)).orderBy(desc(activityEvents.id));

  it("records a signed-out search at city level, without Google configured", async () => {
    const app = await getApp();
    const res = await request(app).get("/api/stringers/search").query({ query: "Boise, ID" }).set("X-Forwarded-For", fromIp());
    expect(res.status).toBe(503);
    const [ev] = await searches(eq(activityEvents.city, "Boise"));
    expect(ev).toBeTruthy();
    expect(ev.userId).toBeNull();
    expect(ev.state).toBe("ID");
    expect(ev.meta).toEqual({ results: 0 });
  });

  it("turns coordinates into a city and drops them", async () => {
    const { agent, user } = await signUp();
    // Downtown Denver.
    const res = await agent.get("/api/stringers/search").query({ lat: "39.7392", lng: "-104.9903" }).set("X-Forwarded-For", fromIp());
    expect(res.status).toBe(503);
    const [ev] = await searches(eq(activityEvents.userId, user.id));
    expect(ev.state).toBe("CO");
    expect(ev.city).toBeTruthy();
    const stored = JSON.stringify(ev);
    expect(stored).not.toMatch(/39\.73|104\.99|"lat"|"lng"/);
    // Signed-in search with no home area sets one, marked as from search.
    const u = (await storage.getUserById(user.id))!;
    expect(u.homeState).toBe("CO");
    expect(u.locationSource).toBe("search");
  });

  it("never overrides a home area the player entered", async () => {
    const { agent, user } = await signUp();
    await agent.patch("/api/account/location").send({ text: "97214" });
    await agent.get("/api/stringers/search").query({ query: "Miami, FL" }).set("X-Forwarded-For", fromIp());
    const [ev] = await searches(eq(activityEvents.userId, user.id));
    expect(ev).toMatchObject({ city: "Miami", state: "FL" });
    const u = (await storage.getUserById(user.id))!;
    expect(u).toMatchObject({ homeCity: "Portland", homeState: "OR", homeZip: "97214", locationSource: "entered" });

    // A later search updates an area that came from a search.
    const other = await signUp();
    await other.agent.get("/api/stringers/search").query({ query: "Miami, FL" }).set("X-Forwarded-For", fromIp());
    await other.agent.get("/api/stringers/search").query({ query: "Seattle, WA" }).set("X-Forwarded-For", fromIp());
    expect((await storage.getUserById(other.user.id))!).toMatchObject({ homeCity: "Seattle", homeState: "WA", locationSource: "search" });
  });

  it("still records a search it can't place", async () => {
    const { agent, user } = await signUp();
    const res = await agent.get("/api/stringers/search").query({ query: "qqqq zzzz" }).set("X-Forwarded-For", fromIp());
    expect(res.status).toBe(503);
    const [ev] = await searches(eq(activityEvents.userId, user.id));
    expect(ev).toMatchObject({ city: null, state: null, zip: null });
    expect((await storage.getUserById(user.id))!.homeCity).toBeNull();
  });
});

describe("city centroids", () => {
  it("ignore bad records in the ZIP data (New York has one with a flipped longitude)", async () => {
    const { lookupCity } = await import("../server/geo");
    const nyc = lookupCity("New York", "NY")!;
    expect(nyc.longitude).toBeLessThan(-73.8);
    expect(nyc.longitude).toBeGreaterThan(-74.1);
    const bk = lookupCity("Brooklyn", "NY")!;
    // Brooklyn to Manhattan is a few miles, not ~48.
    expect(Math.abs(nyc.longitude - bk.longitude)).toBeLessThan(0.15);
  });
});
