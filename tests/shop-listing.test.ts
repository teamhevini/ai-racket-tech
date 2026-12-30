import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import express from "express";
import { and, eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { activityEvents, shops } from "../shared/schema";
import { seoHtml, sitemapUrls } from "../server/seo/render";
import { mergeNearby } from "../server/nearby";

/**
 * Two admin switches per shop.
 *
 * Hide from listings: a shop filed in the wrong place (The Stringing Room is in
 * Liverpool, England, not Liverpool, NY) leaves every public list and page, while
 * its owner keeps their dashboard and every booking stays.
 *
 * Run by the 10IS team: a shop Hevini runs (Vini Strings) is labelled wherever a
 * player sees it. A label only: order stays distance, and free players still see
 * every 10IS shop nearby.
 */

const TEMPLATE = fs.readFileSync(path.resolve(__dirname, "../client/index.html"), "utf8");
let site: express.Express | null = null;
async function web() {
  if (site) return site;
  const api = await getApp();
  site = express();
  site.use(api);
  site.use("*", seoHtml(async () => TEMPLATE));
  return site;
}
const crawl = async (url: string) => request(await web()).get(url).set("User-Agent", "Googlebot/2.1");
const robots = (html: string) => /<meta name="robots" content="([^"]+)"/.exec(html)?.[1] ?? null;

let ip = 0;
const fromIp = () => `10.77.${(ip >> 8) & 255}.${ip++ & 255}`;
let n = 0;
const uniq = (s: string) => `${s} ${Date.now().toString(36)}${n++}`;
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

async function openShop(o: { name: string; zip: string; city?: string }) {
  const owner = await signUp();
  const res = await owner.agent.post("/api/shop").send({ name: o.name, zip: o.zip, city: o.city, address: "1 Court Rd", labourCents: 2000, turnaroundHours: 48 });
  if (res.status !== 201) throw new Error(`shop: ${res.status} ${JSON.stringify(res.body)}`);
  return { ...owner, shop: res.body as { id: number; slug: string; name: string } };
}

async function admin() {
  const a = await signUp();
  await storage.updateUser(a.user.id, { isAdmin: true });
  return a;
}

type Result = { kind: "shop" | "place"; distanceMiles: number | null; shop?: { name: string; affiliatedWith10is?: boolean } };
const shopNames = (rs: Result[], tag: string) => rs.filter((r) => r.kind === "shop" && r.shop!.name.startsWith(tag)).map((r) => r.shop!.name);

describe("admin shop switches", () => {
  it("are admin only, validate their input, and every flip is logged", async () => {
    const app = await getApp();
    const { shop } = await openShop({ name: uniq("Switch"), zip: "97214" });
    expect((await request(app).get("/api/admin/shops")).status).toBe(401);
    const player = await signUp();
    expect((await player.agent.get("/api/admin/shops")).status).toBe(403);
    expect((await player.agent.patch(`/api/admin/shops/${shop.id}`).send({ listed: false })).status).toBe(403);

    const a = await admin();
    const list = (await a.agent.get("/api/admin/shops")).body as Array<{ id: number; listed: boolean; affiliatedWith10is: boolean }>;
    expect(list.find((s) => s.id === shop.id)).toMatchObject({ listed: true, affiliatedWith10is: false });
    expect((await a.agent.patch(`/api/admin/shops/${shop.id}`).send({ plan: "pro" })).status).toBe(400);
    expect((await a.agent.patch(`/api/admin/shops/999999`).send({ listed: false })).status).toBe(404);

    const res = await a.agent.patch(`/api/admin/shops/${shop.id}`).send({ listed: false, affiliatedWith10is: true });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: shop.id, listed: false, affiliatedWith10is: true });
    const logged = await db
      .select()
      .from(activityEvents)
      .where(and(eq(activityEvents.userId, a.user.id), eq(activityEvents.kind, "admin_shop_update")));
    expect(logged).toHaveLength(1);
    expect(logged[0].meta).toMatchObject({ shopId: shop.id, listed: false, affiliatedWith10is: true });
    // Nothing changed: nothing logged.
    await a.agent.patch(`/api/admin/shops/${shop.id}`).send({ listed: false });
    expect(
      await db.select().from(activityEvents).where(and(eq(activityEvents.userId, a.user.id), eq(activityEvents.kind, "admin_shop_update"))),
    ).toHaveLength(1);
  });
});

describe("hide from listings", () => {
  it("takes a shop out of nearby, its city page, the sitemap, search and its public page; the owner and bookings stay", async () => {
    const tag = uniq("Stringing Room");
    const hidden = await openShop({ name: `${tag} Liverpool`, zip: "13088", city: "Liverpool" }); // Liverpool, NY
    const other = await openShop({ name: `${tag} Syracuse`, zip: "13202" }); // Syracuse, ~6 mi
    const app = await getApp();

    // A player books before the switch is flipped.
    const player = await signUp();
    const booking = await player.agent.post(`/api/shops/${hidden.shop.slug}/bookings`).send({ racketLabel: "Pure Drive", dropOffAt: tomorrow() });
    expect(booking.status).toBe(201);

    // Listed: everywhere.
    const near = async () => (await request(app).get("/api/stringers/nearby?q=13088").set("X-Forwarded-For", fromIp())).body.results as Result[];
    expect(shopNames(await near(), tag)).toContain(hidden.shop.name);
    expect(robots((await crawl("/stringers/ny/liverpool")).text)).toMatch(/^index/);
    expect(await sitemapUrls()).toContain("/stringers/ny/liverpool");

    const a = await admin();
    expect((await a.agent.patch(`/api/admin/shops/${hidden.shop.id}`).send({ listed: false })).status).toBe(200);

    // Nearby: gone, and the other shop is still there.
    expect(shopNames(await near(), tag)).toEqual([other.shop.name]);

    // City page: no longer lists it, and with no shops left Liverpool, NY is noindex and out of the sitemap.
    const city = await crawl("/stringers/ny/liverpool");
    expect(city.text).not.toContain(hidden.shop.name);
    expect(robots(city.text)).toBe("noindex,follow");
    const cityApi = (await request(app).get("/api/stringers/city/ny/liverpool")).body;
    expect(cityApi.shops.map((x: { shop: { name: string } }) => x.shop.name)).not.toContain(hidden.shop.name);
    expect((await request(app).get("/api/stringers/cities")).body.some((c: { path: string }) => c.path === "/stringers/ny/liverpool")).toBe(false);
    const syracuse = await crawl("/stringers/ny/syracuse");
    expect(syracuse.text).toContain(other.shop.name);
    expect(syracuse.text).not.toContain(hidden.shop.name);

    // Sitemap: neither the shop nor the empty city.
    const xml = (await request(await web()).get("/sitemap.xml")).text;
    expect(xml).not.toContain(`/shops/${hidden.shop.slug}<`);
    expect(xml).not.toContain("/stringers/ny/liverpool<");
    expect(xml).toContain(`/shops/${other.shop.slug}<`);

    // A to Z list and directory search.
    expect((await crawl("/stringers/all")).text).not.toContain(hidden.shop.name);
    const search = (await request(app).get(`/api/shops?q=${encodeURIComponent(tag)}`)).body as Array<{ name: string }>;
    expect(search.map((s) => s.name)).toEqual([other.shop.name]);

    // Its public page: a noindexed 404 that says it isn't listed, for crawlers and the API alike.
    const pageRes = await crawl(`/shops/${hidden.shop.slug}`);
    expect(pageRes.status).toBe(404);
    expect(robots(pageRes.text)).toMatch(/^noindex/);
    expect(pageRes.text).toContain("isn't listed on 10IS");
    expect(pageRes.text).not.toContain("1 Court Rd");
    expect((await request(app).get(`/api/shops/${hidden.shop.slug}`)).status).toBe(404);
    expect((await player.agent.get(`/api/shops/${hidden.shop.slug}`)).status).toBe(404);
    // No new bookings.
    expect((await player.agent.post(`/api/shops/${hidden.shop.slug}/bookings`).send({ racketLabel: "Pure Drive", dropOffAt: tomorrow() })).status).toBe(404);

    // The owner still signs in to their dashboard and sees their page (marked hidden) and their queue.
    const me = await hidden.agent.get("/api/shop/me");
    expect(me.status).toBe(200);
    expect(me.body.shop.id).toBe(hidden.shop.id);
    const own = await hidden.agent.get(`/api/shops/${hidden.shop.slug}`);
    expect(own.status).toBe(200);
    expect(own.body.listed).toBe(false);
    const queue = await hidden.agent.get("/api/shop/queue");
    expect(queue.status).toBe(200);
    expect(JSON.stringify(queue.body)).toContain(`"id":${booking.body.id}`);

    // The player's booking and history are intact.
    const mine = await player.agent.get(`/api/bookings/${booking.body.id}`);
    expect(mine.status).toBe(200);
    const [row] = await db.select().from(shops).where(eq(shops.id, hidden.shop.id));
    expect(row.ownerUserId).toBe(hidden.user.id);

    // Flipping it back restores everything.
    await a.agent.patch(`/api/admin/shops/${hidden.shop.id}`).send({ listed: true });
    expect(shopNames(await near(), tag)).toContain(hidden.shop.name);
    expect(await sitemapUrls()).toContain(`/shops/${hidden.shop.slug}`);
    expect((await request(app).get(`/api/shops/${hidden.shop.slug}`)).status).toBe(200);
  });

  it("mergeNearby drops a hidden shop even when it's the nearest", () => {
    const here = { lat: 39.07, lng: -76.54 };
    const { items } = mergeNearby({
      origin: here,
      shops: [
        { shop: { id: 1, name: "Hidden", listed: false }, point: here },
        { shop: { id: 2, name: "Shown", listed: true }, point: { lat: 39.1, lng: -76.54 } },
      ],
      places: [],
      radiusMiles: 30,
      freeLimit: 1,
    });
    expect(items.map((i) => (i.kind === "shop" ? i.shop.name : null))).toEqual(["Shown"]);
  });
});

describe("run by the 10IS team", () => {
  it("labels the shop on the nearby list, its page and its city page, and changes nothing about order or who sees it", async () => {
    const tag = uniq("Vini");
    // Severna Park, MD and two shops a few miles away.
    const ours = await openShop({ name: `${tag} Strings`, zip: "21146", city: "Severna Park" });
    const b = await openShop({ name: `${tag} Annapolis`, zip: "21401" });
    const c = await openShop({ name: `${tag} Pasadena`, zip: "21122" });
    const app = await getApp();
    const free = await signUp(); // a free player: every 10IS shop within 30 miles still shows

    const nearby = async (who: ReturnType<typeof request.agent> | null, q: string) =>
      (await (who ?? request(app)).get(`/api/stringers/nearby?q=${q}`).set("X-Forwarded-For", fromIp())).body.results as Result[];
    const before = { here: shopNames(await nearby(free.agent, "21146"), tag), there: shopNames(await nearby(null, "21401"), tag) };
    const beforeDist = (await nearby(null, "21401")).filter((r) => r.kind === "shop" && r.shop!.name.startsWith(tag)).map((r) => r.distanceMiles);
    expect(before.here).toHaveLength(3);
    // From Annapolis, Vini Strings is not first: distance decides.
    expect(before.there[0]).toBe(b.shop.name);

    const a = await admin();
    await a.agent.patch(`/api/admin/shops/${ours.shop.id}`).send({ affiliatedWith10is: true });

    // Same lists, same order, same distances; free players still see all three.
    expect(shopNames(await nearby(free.agent, "21146"), tag)).toEqual(before.here);
    const after = await nearby(null, "21401");
    expect(shopNames(after, tag)).toEqual(before.there);
    expect(after.filter((r) => r.kind === "shop" && r.shop!.name.startsWith(tag)).map((r) => r.distanceMiles)).toEqual(beforeDist);
    expect(before.there).toContain(c.shop.name);

    // The label travels with the shop wherever players see it.
    const flagged = after.find((r) => r.shop?.name === ours.shop.name)!;
    expect(flagged.shop!.affiliatedWith10is).toBe(true);
    expect(after.find((r) => r.shop?.name === b.shop.name)!.shop!.affiliatedWith10is).toBe(false);
    expect((await request(app).get(`/api/shops/${ours.shop.slug}`)).body.affiliatedWith10is).toBe(true);
    const directory = (await request(app).get(`/api/shops?q=${encodeURIComponent(tag)}`)).body as Array<{ name: string; affiliatedWith10is: boolean }>;
    expect(directory.find((s) => s.name === ours.shop.name)!.affiliatedWith10is).toBe(true);
    const cityApi = (await request(app).get("/api/stringers/city/md/severna-park")).body;
    expect(cityApi.shops.find((x: { shop: { name: string } }) => x.shop.name === ours.shop.name).shop.affiliatedWith10is).toBe(true);

    // Server-rendered pages say it in words.
    expect((await crawl(`/shops/${ours.shop.slug}`)).text).toContain("Run by the team behind 10IS");
    const cityPage = await crawl("/stringers/md/severna-park");
    expect(cityPage.text).toContain("Run by the team behind 10IS");
    const annapolis = await crawl("/stringers/md/annapolis");
    expect(annapolis.text.indexOf(b.shop.name)).toBeLessThan(annapolis.text.indexOf(ours.shop.name));
    expect((await crawl(`/shops/${b.shop.slug}`)).text).not.toContain("Run by the team behind 10IS");
  });

  it("mergeNearby ignores the label: order is distance only", () => {
    const here = { lat: 39.07, lng: -76.54 };
    const list = (flag: boolean) =>
      mergeNearby({
        origin: here,
        shops: [
          { shop: { id: 1, name: "Ours", affiliatedWith10is: flag }, point: { lat: 39.2, lng: -76.54 } },
          { shop: { id: 2, name: "Theirs", affiliatedWith10is: false }, point: { lat: 39.1, lng: -76.54 } },
        ],
        places: [],
        radiusMiles: 30,
        freeLimit: 0,
      }).items.map((i) => (i.kind === "shop" ? i.shop.name : null));
    expect(list(true)).toEqual(["Theirs", "Ours"]);
    expect(list(true)).toEqual(list(false));
  });
});
