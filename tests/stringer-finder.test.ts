import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, request, signUp } from "./helpers";
import { db } from "../server/db";
import { shops, stringerInvites } from "../shared/schema";
import { distanceMiles, mergeNearby, sameName } from "../server/nearby";
import { parseUsAddress } from "../shared/address";
import { setSenderForTests } from "../server/email";
import type { OutgoingEmail } from "../server/email/send";

/**
 * The one-view stringer finder: 10IS shops and every other stringer nearby,
 * nearest first, with Book or Invite on each, and players told when an
 * invited stringer joins.
 */

const PDX = { lat: 45.5155, lng: -122.6793 }; // downtown Portland, OR

let ip = 0;
const fromIp = () => `10.88.${(ip >> 8) & 255}.${ip++ & 255}`;
let n = 0;
const uniq = (s: string) => `${s} ${Date.now().toString(36)}${n++}`;

async function openShop(o: { name: string; zip?: string; city?: string; pro?: boolean; inviteCode?: string }) {
  const owner = await signUp();
  const res = await owner.agent.post("/api/shop").send({ name: o.name, zip: o.zip, city: o.city, inviteCode: o.inviteCode });
  if (res.status !== 201) throw new Error(`shop: ${res.status} ${JSON.stringify(res.body)}`);
  if (o.pro) await db.update(shops).set({ plan: "pro" }).where(eq(shops.id, res.body.id));
  return { ...owner, shop: res.body as { id: number; slug: string; name: string } };
}

type Result = { kind: "shop" | "place"; distanceMiles: number | null; shop?: { name: string; slug: string }; place?: { name: string; placeId: string }; invited?: boolean };
const names = (rs: Result[]) => rs.map((r) => (r.kind === "shop" ? r.shop!.name : r.place!.name));

// ─── The merge itself ───────────────────────────────────────────────────────

describe("mergeNearby", () => {
  const shop = (id: number, name: string, lat: number, lng: number, placeId: string | null = null) => ({ shop: { id, name, placeId }, point: { lat, lng } });
  const place = (id: string, name: string, lat: number, lng: number) => ({ place_id: id, name, address: "", geometry: { location: { lat, lng } } });

  it("puts 10IS shops and other stringers in one list, nearest first", () => {
    const { items } = mergeNearby({
      origin: PDX,
      shops: [shop(1, "Far Shop", 45.6, -122.5), shop(2, "Near Shop", 45.52, -122.68)],
      places: [place("a", "Mid Place", 45.55, -122.65), place("b", "Next Door", 45.516, -122.679)],
      radiusMiles: 30,
    });
    expect(items.map((i) => (i.kind === "shop" ? i.shop.name : i.place.name))).toEqual(["Next Door", "Near Shop", "Mid Place", "Far Shop"]);
    const d = items.map((i) => i.distanceMiles!);
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it("never orders by plan: a farther Pro shop stays behind a nearer free one", () => {
    const { items } = mergeNearby({
      origin: PDX,
      shops: [
        { shop: { id: 1, name: "Pro Shop", placeId: null, plan: "pro" }, point: { lat: 45.7, lng: -122.6 } },
        { shop: { id: 2, name: "Free Shop", placeId: null, plan: "free" }, point: { lat: 45.52, lng: -122.68 } },
      ],
      places: [],
      radiusMiles: 30,
    });
    expect(items.map((i) => (i.kind === "shop" ? i.shop.name : ""))).toEqual(["Free Shop", "Pro Shop"]);
  });

  it("shows a stringer once: a Google result that is a 10IS shop becomes the shop", () => {
    const { items } = mergeNearby({
      origin: PDX,
      shops: [shop(1, "Baseline Stringing", 45.52, -122.68), shop(2, "Linked Shop", 45.53, -122.6, "gp-linked")],
      places: [
        place("gp-base", "Baseline Stringing LLC", 45.521, -122.681), // same name, a few hundred metres away
        place("gp-linked", "Totally Different Listing Name", 45.53, -122.6), // linked by place id
        place("gp-other", "Baseline Stringing", 47.6, -122.3), // same name, other city: a different shop (and out of range)
        place("gp-real", "Court Side Strings", 45.54, -122.66),
      ],
      radiusMiles: 30,
    });
    expect(items.filter((i) => i.kind === "place").map((i) => (i.kind === "place" ? i.place.place_id : ""))).toEqual(["gp-real"]);
    expect(items.filter((i) => i.kind === "shop")).toHaveLength(2);
  });

  it("uses a shop's own Google pin for its distance when Google lists it", () => {
    const { items } = mergeNearby({
      origin: PDX,
      shops: [shop(1, "Zip Centre Shop", 45.6, -122.6, "gp-pin")], // ZIP centre ~7 mi away
      places: [place("gp-pin", "Zip Centre Shop", 45.516, -122.679)], // the real door, next to the origin
      radiusMiles: 30,
    });
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("shop");
    expect(items[0].distanceMiles!).toBeLessThan(0.5);
  });

  it("a shop just outside the radius still absorbs its own Google listing (no Invite card for a 10IS shop)", () => {
    const { items } = mergeNearby({
      origin: PDX,
      shops: [shop(1, "Edge Shop", 45.95, -122.68, "gp-edge")], // ZIP centre ~30.4 mi away
      places: [place("gp-edge", "Edge Shop", 45.9, -122.68)], // its door ~26.9 mi away
      radiusMiles: 30,
    });
    expect(items.map((i) => i.kind)).toEqual(["shop"]);
  });

  it("taking a rival's name hides nothing more than 3 miles off and never moves a shop up", () => {
    const { items } = mergeNearby({
      origin: PDX,
      shops: [shop(1, "Joe's Stringing", 45.6, -122.6)], // a copycat ~7 mi out
      places: [place("gp-joe", "Joe's Stringing", 45.52, -122.68)], // the real Joe, next door
      radiusMiles: 30,
    });
    expect(items.map((i) => i.kind)).toEqual(["place", "shop"]);
    expect(items[1].distanceMiles!).toBeGreaterThan(5);
  });

  it("drops anything beyond the radius and shops we can't place", () => {
    const { items } = mergeNearby({
      origin: PDX,
      shops: [shop(1, "Seattle Shop", 47.6, -122.33), { shop: { id: 2, name: "Nowhere", placeId: null }, point: null }],
      places: [place("x", "Salem Strings", 44.94, -123.03)],
      radiusMiles: 30,
    });
    expect(items).toHaveLength(0);
    const wide = mergeNearby({ origin: PDX, shops: [shop(1, "Seattle Shop", 47.6, -122.33)], places: [place("x", "Salem Strings", 44.94, -123.03)], radiusMiles: 200 });
    expect(wide.items.map((i) => i.kind)).toEqual(["place", "shop"]);
  });

  it("a free player's cap only trims stringers who aren't on 10IS; every shop stays bookable", () => {
    const out = mergeNearby({
      origin: PDX,
      shops: [shop(1, "Far 10IS Shop", 45.65, -122.6)],
      places: Array.from({ length: 6 }, (_, i) => place(`p${i}`, `Place ${i}`, 45.52 + i * 0.005, -122.68)),
      radiusMiles: 30,
      freeLimit: 3,
    });
    expect(out.total).toBe(7);
    expect(out.hidden).toBe(3);
    expect(out.items.filter((i) => i.kind === "place")).toHaveLength(3);
    expect(out.items.at(-1)!.kind).toBe("shop");
  });

  it("measures distance and matches names sensibly", () => {
    expect(distanceMiles(PDX, { lat: 47.6062, lng: -122.3321 })).toBeGreaterThan(140);
    expect(distanceMiles(PDX, { lat: 47.6062, lng: -122.3321 })).toBeLessThan(150);
    expect(sameName("The Racquet Shop, Inc.", "racquet shop")).toBe(true);
    expect(sameName("Ace", "Ace Strings")).toBe(false);
  });
});

describe("parseUsAddress", () => {
  it("splits a Google address into the shop form's fields", () => {
    expect(parseUsAddress("1 Court Rd, Portland, OR 97214, USA")).toEqual({ street: "1 Court Rd", city: "Portland", state: "OR", zip: "97214" });
    expect(parseUsAddress("Suite 4, 22 Main St, Austin, TX 78701")).toEqual({ street: "Suite 4, 22 Main St", city: "Austin", state: "TX", zip: "78701" });
    expect(parseUsAddress("Portland, OR")).toEqual({ street: null, city: "Portland", state: "OR", zip: null });
    expect(parseUsAddress("1 Court Rd, Portland")).toEqual({ street: "1 Court Rd", city: "Portland", state: null, zip: null });
    expect(parseUsAddress(null)).toEqual({ street: null, city: null, state: null, zip: null });
  });
});

// ─── The endpoint, without Google (how dev and a missing key behave) ─────────

let savedKey: string | undefined;
beforeAll(() => {
  savedKey = process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY;
});
afterAll(() => {
  if (savedKey !== undefined) process.env.GOOGLE_MAPS_API_KEY = savedKey;
  else delete process.env.GOOGLE_MAPS_API_KEY;
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GOOGLE_MAPS_API_KEY;
  setSenderForTests(null);
});

describe("GET /api/stringers/nearby", () => {
  it("lists 10IS shops by distance from a typed ZIP, never by plan, and says Google search is off", async () => {
    const tag = uniq("Pdx");
    const far = await openShop({ name: `${tag} Lake Oswego Pro`, zip: "97035", pro: true }); // ~8 mi south
    const near = await openShop({ name: `${tag} Downtown`, zip: "97205" }); // downtown
    await openShop({ name: `${tag} Seattle`, zip: "98101" }); // ~145 mi: out of range
    await openShop({ name: `${tag} Unplaced`, city: "Nowhereville" });
    const app = await getApp();

    const res = await request(app).get("/api/stringers/nearby?q=97214").set("X-Forwarded-For", fromIp());
    expect(res.status).toBe(200);
    expect(res.body.places).toBe("off");
    expect(res.body.origin).toMatchObject({ label: "Portland, OR 97214", source: "search", saveAs: "97214" });
    const mine = (res.body.results as Result[]).filter((r) => r.kind === "shop" && r.shop!.name.startsWith(tag));
    expect(names(mine)).toEqual([near.shop.name, far.shop.name]);
    expect(mine[0].distanceMiles!).toBeLessThan(mine[1].distanceMiles!);
    expect(JSON.stringify(res.body)).not.toContain("ownerUserId");

    // Wider radius brings Seattle in, still nearest first.
    const wide = await request(app).get("/api/stringers/nearby?q=97214&radius=100").set("X-Forwarded-For", fromIp());
    expect(names((wide.body.results as Result[]).filter((r) => r.kind === "shop" && r.shop!.name.startsWith(tag)))).toEqual([near.shop.name, far.shop.name]);
    const wider = await request(app).get("/api/stringers/nearby?lat=45.5155&lng=-122.6793&radius=100").set("X-Forwarded-For", fromIp());
    expect(wider.body.origin.source).toBe("gps");
    expect(wider.body.origin.label).toBe("Portland, OR");
  });

  it("explains a place it can't find, and needs a place to start from", async () => {
    const app = await getApp();
    const bad = await request(app).get("/api/stringers/nearby?q=Qwertyuiop").set("X-Forwarded-For", fromIp());
    expect(bad.status).toBe(404);
    expect(bad.body.message).toMatch(/ZIP/);
    expect((await request(app).get("/api/stringers/nearby").set("X-Forwarded-For", fromIp())).status).toBe(400);
    expect((await request(app).get("/api/stringers/nearby?lat=999&lng=0").set("X-Forwarded-For", fromIp())).status).toBe(400);
  });

  it("uses the saved home area, and never saves one without the player saying so", async () => {
    const p = await signUp();
    expect((await p.agent.get("/api/stringers/nearby?home=1")).status).toBe(400);
    await p.agent.get("/api/stringers/nearby?q=Austin, TX");
    expect((await p.agent.get("/api/account/location")).body.homeCity).toBeNull();
    await p.agent.patch("/api/account/location").send({ text: "Austin, TX" });
    const home = await p.agent.get("/api/stringers/nearby?home=1");
    expect(home.status).toBe(200);
    expect(home.body.origin).toMatchObject({ label: "Austin, TX", source: "home", saveAs: null });
  });
});

// ─── With Google: the merged list ───────────────────────────────────────────

function stubPlaces(places: Array<{ id: string; name: string; lat: number; lng: number; address?: string }>) {
  const real = globalThis.fetch;
  const mock = vi.fn(async (url: unknown, init?: unknown) => {
    if (String(url).includes("places.googleapis.com")) {
      return new Response(
        JSON.stringify({
          places: places.map((p) => ({
            id: p.id,
            displayName: { text: p.name },
            formattedAddress: p.address ?? `${p.name} St, Portland, OR 97214, USA`,
            location: { latitude: p.lat, longitude: p.lng },
          })),
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return real(url as RequestInfo, init as RequestInit);
  });
  vi.stubGlobal("fetch", mock);
  process.env.GOOGLE_MAPS_API_KEY = "test-key";
  return mock;
}

describe("merged list with every local stringer", () => {
  it("one list, nearest first; the 10IS shop gets Book and isn't listed twice; free players see every shop", async () => {
    const tag = uniq("Merge");
    const shop = await openShop({ name: `${tag} Baseline`, zip: "97214" });
    stubPlaces([
      { id: `${tag}-dup`, name: `${tag} Baseline`, lat: 45.514, lng: -122.64 }, // the same shop on Google
      ...Array.from({ length: 5 }, (_, i) => ({ id: `${tag}-p${i}`, name: `${tag} Place ${i}`, lat: 45.516 + i * 0.01, lng: -122.6793 })),
    ]);
    const free = await signUp();
    const res = await free.agent.get(`/api/stringers/nearby?lat=${PDX.lat}&lng=${PDX.lng}`);
    expect(res.status).toBe(200);
    expect(res.body.places).toBe("ok");
    const rs = res.body.results as Result[];
    expect(rs.filter((r) => r.kind === "shop" && r.shop!.slug === shop.shop.slug)).toHaveLength(1);
    expect(rs.some((r) => r.kind === "place" && r.place!.placeId === `${tag}-dup`)).toBe(false);
    // Free: the nearest 3 others plus every shop on 10IS.
    expect(rs.filter((r) => r.kind === "place")).toHaveLength(3);
    expect(res.body.limited).toBe(true);
    const d = rs.map((r) => r.distanceMiles!);
    expect([...d].sort((a, b) => a - b)).toEqual(d);

    const pro = await signUp({ tier: "pro" });
    const all = (await pro.agent.get(`/api/stringers/nearby?lat=${PDX.lat}&lng=${PDX.lng}`)).body;
    expect((all.results as Result[]).filter((r) => r.kind === "place")).toHaveLength(5);
    expect(all.limited).toBe(false);
  });

  it("still lists 10IS shops when Google fails", async () => {
    const tag = uniq("Down");
    await openShop({ name: `${tag} Shop`, zip: "97214" });
    process.env.GOOGLE_MAPS_API_KEY = "test-key";
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: unknown) => (String(url).includes("googleapis") ? new Response("{}", { status: 500 }) : real(url as RequestInfo, init as RequestInit))));
    const app = await getApp();
    const res = await request(app).get("/api/stringers/nearby?q=97214").set("X-Forwarded-For", fromIp());
    expect(res.status).toBe(200);
    expect(res.body.places).toBe("error");
    expect(names(res.body.results).some((x) => x === `${tag} Shop`)).toBe(true);
  });
});

// ─── Invite any result, get told when they join ─────────────────────────────

describe("inviting a nearby stringer without saving them", () => {
  it("invites from a search result, marks it Invited, prefills their shop, and tells every inviter when they join", async () => {
    const tag = uniq("Inv");
    const placeId = `${tag}-gp`;
    const place = { placeId, name: `${tag} Court Strings`, address: "12 Court Rd, Portland, OR 97214, USA" };
    const mail: OutgoingEmail[] = [];
    setSenderForTests(async (m) => {
      mail.push(m);
    });

    const maria = await signUp();
    const inv = await maria.agent.post("/api/stringers/invites").send(place);
    expect(inv.status).toBe(200);
    expect(inv.body.url).toContain(`/shop/new?invite=${inv.body.code}`);
    expect(inv.body.tracked).toBe(true);
    expect(inv.body.message).toContain("it's Test");
    // Sharing again gives the same link.
    expect((await maria.agent.post("/api/stringers/invites").send(place)).body.code).toBe(inv.body.code);
    // Nothing was saved to "My stringers".
    expect((await maria.agent.get("/api/stringers/saved")).body).toHaveLength(0);

    // The list now says Invited.
    stubPlaces([{ id: placeId, name: place.name, lat: 45.515, lng: -122.64, address: place.address }]);
    const listed = (await maria.agent.get("/api/stringers/nearby?q=97214")).body.results as Result[];
    expect(listed.find((r) => r.kind === "place" && r.place!.placeId === placeId)?.invited).toBe(true);
    vi.unstubAllGlobals();

    // A second player invites the same shop; a signed-out visitor does too (no one to tell).
    const sam = await signUp();
    const samCode = (await sam.agent.post("/api/stringers/invites").send(place)).body.code;
    const app = await getApp();
    const anon = await request(app).post("/api/stringers/invites").set("X-Forwarded-For", fromIp()).send(place);
    expect(anon.status).toBe(200);
    expect(anon.body.tracked).toBe(false);
    expect(anon.body.message).toMatch(/^Hi. I play tennis near you/);

    // The stringer opens the link: their name and address are already filled in. No emails or ids leak.
    const pub = (await request(app).get(`/api/invites/${inv.body.code}`)).body;
    expect(pub).toMatchObject({ inviterFirstName: "Test", stringerName: place.name, address: "12 Court Rd", city: "Portland", zip: "97214", accepted: false });
    expect(JSON.stringify(pub)).not.toContain("@");
    expect((await request(app).get(`/api/invites/${anon.body.code}`)).body.inviterFirstName).toBeNull();

    const stringer = await openShop({ name: place.name, zip: "97214", inviteCode: inv.body.code });
    const [row] = await db.select().from(shops).where(eq(shops.id, stringer.shop.id));
    expect(row.placeId).toBe(placeId);

    // Both players who invited are linked and emailed, once each.
    for (const p of [maria, sam]) {
      const mine = (await p.agent.get("/api/stringers/saved")).body;
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ stringerName: place.name, shopSlug: stringer.shop.slug, stringerPlaceId: placeId });
      const joined = (await p.agent.get("/api/invites/joined")).body;
      expect(joined).toEqual([{ id: expect.any(Number), shop: { name: place.name, slug: stringer.shop.slug, city: "Portland" } }]);
    }
    expect(mail.map((m) => m.to).sort()).toEqual([maria.email, sam.email].sort());
    expect(mail[0].subject).toContain(`${place.name} joined 10IS`);
    expect(mail[0].html).toContain(`/shops/${stringer.shop.slug}?book=1`);
    const [samInvite] = await db.select().from(stringerInvites).where(eq(stringerInvites.code, samCode));
    expect(samInvite.acceptedShopId).toBe(stringer.shop.id);

    // Seen once, gone.
    const j = (await maria.agent.get("/api/invites/joined")).body[0];
    expect((await maria.agent.post(`/api/invites/${j.id}/seen`)).status).toBe(200);
    expect((await maria.agent.get("/api/invites/joined")).body).toHaveLength(0);
    // Sam can't clear Maria's.
    await sam.agent.post(`/api/invites/${j.id}/seen`);
    expect((await sam.agent.get("/api/invites/joined")).body).toHaveLength(1);

    // Search now shows them as a 10IS shop with Book, not as a place to invite.
    stubPlaces([{ id: placeId, name: "Listing under another name", lat: 45.515, lng: -122.64 }]);
    const after = (await maria.agent.get("/api/stringers/nearby?q=97214")).body.results as Result[];
    expect(after.some((r) => r.kind === "place" && r.place!.placeId === placeId)).toBe(false);
    expect(after.some((r) => r.kind === "shop" && r.shop!.slug === stringer.shop.slug)).toBe(true);
    // And inviting them again is refused with the way to book.
    const again = await maria.agent.post("/api/stringers/invites").send(place);
    expect(again.status).toBe(409);
    expect(again.body.slug).toBe(stringer.shop.slug);
  });

  it("an invite to a stringer the player already saved is the same invite, and My stringers shows Invited", async () => {
    const tag = uniq("Saved");
    const p = await signUp();
    const saved = (await p.agent.post("/api/stringers/saved").send({ stringerName: `${tag} Ana`, stringerPlaceId: `${tag}-gp` })).body;
    const fromCard = (await p.agent.post(`/api/stringers/saved/${saved.id}/invite`)).body.code;
    const fromList = (await p.agent.post("/api/stringers/invites").send({ placeId: `${tag}-gp`, name: `${tag} Ana` })).body.code;
    expect(fromList).toBe(fromCard);
    expect((await p.agent.get("/api/stringers/saved")).body[0].invited).toBe(true);

    // When Ana opens her shop through it, the saved entry is linked (not duplicated) and Ana is told nothing about the player but a first name.
    const ana = await openShop({ name: `${tag} Ana Strings`, zip: "97214", inviteCode: fromCard });
    const mine = (await p.agent.get("/api/stringers/saved")).body;
    expect(mine).toHaveLength(1);
    expect(mine[0].shopSlug).toBe(ana.shop.slug);
  });

  it("validates the invite and refuses a stringer inviting themself", async () => {
    const p = await signUp();
    expect((await p.agent.post("/api/stringers/invites").send({ name: "No id" })).status).toBe(400);
    const code = (await p.agent.post("/api/stringers/invites").send({ placeId: uniq("self"), name: "Me Myself" })).body.code;
    // The inviter opening their own link doesn't link to themselves.
    const own = await p.agent.post("/api/shop").send({ name: "My Own Shop", zip: "97214", inviteCode: code });
    expect(own.status).toBe(201);
    const [inv] = await db.select().from(stringerInvites).where(eq(stringerInvites.code, code));
    expect(inv.acceptedAt).toBeNull();
  });
});

describe("invite safety (review pass 2)", () => {
  it("a shop can't claim another stringer's listing, or the players who invited them, through a forged invite", async () => {
    const tag = uniq("Rival");
    const joe = { placeId: `${tag}-joe`, name: `${tag} Joe's Stringing`, address: "5 Net St, Portland, OR 97214, USA" };
    const player = await signUp();
    await player.agent.post("/api/stringers/invites").send(joe);

    // A rival makes its own invite to Joe's listing (signed out) and links it to its shop.
    const app = await getApp();
    const forged = (await request(app).post("/api/stringers/invites").set("X-Forwarded-For", fromIp()).send(joe)).body.code;
    const rival = await openShop({ name: `${tag} Rival Racquets`, zip: "97214" });
    expect((await rival.agent.post(`/api/shop/invites/${forged}/accept`)).status).toBe(200);

    const [row] = await db.select().from(shops).where(eq(shops.id, rival.shop.id));
    expect(row.placeId).toBeNull();
    expect((await player.agent.get("/api/stringers/saved")).body).toHaveLength(0);
    expect((await player.agent.get("/api/invites/joined")).body).toHaveLength(0);
    // Joe still shows as Joe, to invite.
    stubPlaces([{ id: joe.placeId, name: joe.name, lat: 45.515, lng: -122.64 }]);
    const rs = (await player.agent.get("/api/stringers/nearby?q=97214")).body.results as Result[];
    expect(rs.some((r) => r.kind === "place" && r.place!.placeId === joe.placeId)).toBe(true);
  });

  it("one player, one invite, one email: list-then-save-then-invite reuses the same link", async () => {
    const tag = uniq("Once");
    const mail: OutgoingEmail[] = [];
    setSenderForTests(async (m) => {
      mail.push(m);
    });
    const place = { placeId: `${tag}-gp`, name: `${tag} Once Strings`, address: "9 Ace Ave, Portland, OR 97214, USA" };
    const p = await signUp();
    const fromList = (await p.agent.post("/api/stringers/invites").send(place)).body.code;
    const saved = (await p.agent.post("/api/stringers/saved").send({ stringerName: place.name, stringerPlaceId: place.placeId, stringerAddress: place.address })).body;
    const fromCard = (await p.agent.post(`/api/stringers/saved/${saved.id}/invite`)).body.code;
    expect(fromCard).toBe(fromList);
    // Two quick taps don't make two invites.
    const [a, b] = await Promise.all([p.agent.post("/api/stringers/invites").send(place), p.agent.post("/api/stringers/invites").send(place)]);
    expect(a.body.code).toBe(fromList);
    expect(b.body.code).toBe(fromList);

    await openShop({ name: place.name, zip: "97214", inviteCode: fromList });
    expect(mail.filter((m) => m.to === p.email)).toHaveLength(1);
    expect((await p.agent.get("/api/invites/joined")).body).toHaveLength(1);
    expect((await p.agent.get("/api/stringers/saved")).body).toHaveLength(1);
    // Already linked: a new invite is refused with the shop to book.
    const again = await p.agent.post("/api/stringers/invites").send({ ...place, placeId: `${tag}-other-listing` });
    expect(again.status).toBe(200); // a different listing is a different stringer
    const linked = await p.agent.post("/api/stringers/invites").send(place);
    expect(linked.status).toBe(409);
    expect(linked.body.slug).toBeTruthy();
  });

  it("tells the inviter when they open their own link", async () => {
    const p = await signUp();
    const code = (await p.agent.post("/api/stringers/invites").send({ placeId: uniq("own"), name: "Own Link Strings" })).body.code;
    expect((await p.agent.get(`/api/invites/${code}`)).body.mine).toBe(true);
    const app = await getApp();
    expect((await request(app).get(`/api/invites/${code}`)).body.mine).toBe(false);
  });
});
