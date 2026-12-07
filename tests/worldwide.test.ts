import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import express from "express";
import { and, eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { activityEvents, shops } from "../shared/schema";
import { seoHtml, sitemapUrls } from "../server/seo/render";
import { clearCityCache } from "../server/seo/cities";
import { parseAddress, parseUsAddress } from "../shared/address";
import { countryOf, currencyFor, distanceUnitFor, guessCountry, isGdpr, normalisePostal, tensionUnitFor } from "../shared/countries";
import { pickLocale } from "../shared/locales";
import { cityPath } from "../shared/seo-paths";
import { priceFor } from "../server/b2b";

/**
 * 10IS opened worldwide on top of a US-only app. These tests pin the two promises
 * that made that safe: every US account and shop behaves exactly as before, and a
 * place outside the US is never filed under US data (a shop in Liverpool, England
 * once became Liverpool, NY).
 */

let savedKey: string | undefined;
beforeEach(() => {
  savedKey = process.env.GOOGLE_MAPS_API_KEY;
  delete process.env.GOOGLE_MAPS_API_KEY; // offline lookups only; no network in tests
  clearCityCache();
});
afterEach(() => {
  if (savedKey !== undefined) process.env.GOOGLE_MAPS_API_KEY = savedKey;
});

let n = 0;
async function shopOwner(body: Record<string, unknown>) {
  const owner = await signUp();
  const res = await owner.agent.post("/api/shop").send({ name: `World Strings ${Date.now()} ${n++}`, labourCents: 1500, ...body });
  return { ...owner, res };
}

describe("countries and languages (shared rules)", () => {
  it("treats a missing country as the US, so every existing row keeps working", () => {
    expect(countryOf(null)).toBe("US");
    expect(countryOf(undefined)).toBe("US");
    expect(countryOf("zz")).toBe("US");
    expect(countryOf("gb")).toBe("GB");
    expect(currencyFor(null)).toBe("USD");
    expect(distanceUnitFor(null)).toBe("mi");
    expect(tensionUnitFor(null)).toBe("lbs");
  });

  it("knows money, distance, tension and consent rules per country", () => {
    expect([currencyFor("GB"), currencyFor("DE"), currencyFor("ES"), currencyFor("CA"), currencyFor("CH")]).toEqual(["GBP", "EUR", "EUR", "CAD", "CHF"]);
    expect([distanceUnitFor("GB"), distanceUnitFor("DE"), distanceUnitFor("AU")]).toEqual(["mi", "km", "km"]);
    expect([tensionUnitFor("GB"), tensionUnitFor("DE"), tensionUnitFor("FR")]).toEqual(["lbs", "kg", "kg"]);
    expect([isGdpr("US"), isGdpr("GB"), isGdpr("DE"), isGdpr("CH"), isGdpr("CA")]).toEqual([false, true, true, true, false]);
  });

  it("checks and tidies postcodes in each country's own format", () => {
    expect(normalisePostal("US", "97214")).toBe("97214");
    expect(normalisePostal("US", "9721")).toBeNull();
    expect(normalisePostal("GB", "l18jq")).toBe("L1 8JQ");
    expect(normalisePostal("GB", "L1")).toBe("L1");
    expect(normalisePostal("GB", "97214")).toBeNull();
    expect(normalisePostal("CA", "m5v2t6")).toBe("M5V 2T6");
    expect(normalisePostal("DE", "80331")).toBe("80331");
    expect(normalisePostal("DE", "8033")).toBeNull();
    expect(normalisePostal("ES", "")).toBe("");
  });

  it("guesses a country from the time zone first (many browsers abroad say en-US)", () => {
    expect(guessCountry(["en-US"], "Europe/London")).toBe("GB");
    expect(guessCountry(["en-US"], "America/Chicago")).toBe("US");
    expect(guessCountry(["de-DE"], null)).toBe("DE");
    expect(guessCountry(["en-US"], "Australia/Sydney")).toBe("AU");
    expect(guessCountry([], null)).toBe("US");
  });

  it("picks a supported language from browser preferences", () => {
    expect(pickLocale("de-CH,de;q=0.9,en;q=0.8")).toBe("de");
    expect(pickLocale(["pt-BR", "es-MX"])).toBe("es");
    expect(pickLocale(["ja-JP"])).toBe("en");
  });

  it("reads addresses in any country, and US addresses exactly as before", () => {
    const us = "1 Court Rd, Portland, OR 97214, USA";
    expect(parseAddress(us)).toEqual({ ...parseUsAddress(us), country: "US" });
    expect(parseAddress("12 Bold St, Liverpool L1 4DS, UK")).toMatchObject({ street: "12 Bold St", city: "Liverpool", zip: "L1 4DS", country: "GB" });
    expect(parseAddress("Leopoldstraße 1, 80802 München, Deutschland")).toMatchObject({ city: "München", zip: "80802", country: "DE" });
    expect(parseAddress("100 King St W, Toronto, ON M5X 1A9, Canada")).toMatchObject({ city: "Toronto", zip: "M5X 1A9", country: "CA" });
    // No country and no "ST 12345" ending: we don't know, so we don't guess.
    expect(parseAddress("1 Court Rd, Portland").country).toBeNull();
  });

  it("keeps US city URLs and puts other countries first in theirs", () => {
    expect(cityPath({ city: "Portland", state: "OR" })).toBe("/stringers/or/portland");
    expect(cityPath({ city: "Portland", state: "OR", country: "US" })).toBe("/stringers/or/portland");
    expect(cityPath({ city: "Liverpool", state: "", country: "GB" })).toBe("/gb/stringers/liverpool");
    expect(cityPath({ city: "München", state: "", country: "DE" })).toBe("/de/stringers/munchen");
  });
});

describe("shops outside the US", () => {
  it("a US shop that says nothing about its country is stored and shown exactly as before", async () => {
    const { res } = await shopOwner({ zip: "97214" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ city: "Portland", state: "OR", zip: "97214", country: null, currency: null, lat: null, lng: null });
    const pub = (await request(await getApp()).get(`/api/shops/${res.body.slug}`)).body;
    expect(pub).toMatchObject({ country: "US", currency: "USD" });
    expect((await shopOwner({ zip: "9721" })).res.status).toBe(400);
  });

  it("files a Liverpool, England shop in England, priced in pounds, never in Liverpool, NY", async () => {
    const { res } = await shopOwner({ country: "GB", city: "Liverpool", zip: "l1 8jq" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ country: "GB", currency: "GBP", city: "Liverpool", zip: "L1 8JQ", state: null });
    expect(res.body.lat).toBeCloseTo(53.41, 1);
    expect(res.body.lng).toBeCloseTo(-2.98, 1);

    const app = await getApp();
    const uk = (await request(app).get("/api/stringers/world/gb/liverpool")).body;
    expect(uk.shops.map((s: { shop: { id: number } }) => s.shop.id)).toContain(res.body.id);
    expect(uk.facts.currency).toBe("GBP");
    const ny = await request(app).get("/api/stringers/city/ny/liverpool");
    expect((ny.body.shops ?? []).map((s: { shop: { id: number } }) => s.shop.id)).not.toContain(res.body.id);
  });

  it("checks the postcode against the shop's country and needs a town it can find", async () => {
    const badPostcode = (await shopOwner({ country: "GB", city: "Liverpool", zip: "97214" })).res;
    expect(badPostcode.status).toBe(400);
    expect(badPostcode.body.field).toBe("zip");
    expect(badPostcode.body.message).toContain("L1 8JQ");
    const noTown = (await shopOwner({ country: "DE", zip: "80331" })).res;
    expect(noTown.status).toBe(400);
    expect(noTown.body.field).toBe("city");
    const unknownTown = (await shopOwner({ country: "FR", city: "Qqqqqqville" })).res;
    expect(unknownTown.status).toBe(400);
    expect(unknownTown.body.field).toBe("city");
    expect((await shopOwner({ country: "DE", city: "München", currency: "XXX" })).res.status).toBe(400);
  });

  it("answers in the shop's language when it asks for one", async () => {
    const owner = await signUp();
    const res = await owner.agent.post("/api/shop").set("Cookie", "lang=de").send({ name: "Saiten Müller", country: "DE", city: "München", zip: "123" });
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Postleitzahl/);
  });

  it("moves a shop between countries cleanly, and edits that don't touch the address leave it alone", async () => {
    const { agent, res } = await shopOwner({ country: "ES", city: "Sevilla" });
    expect(res.body).toMatchObject({ country: "ES", currency: "EUR" });
    const priced = await agent.patch("/api/shop").send({ labourCents: 1800 });
    expect(priced.body).toMatchObject({ country: "ES", currency: "EUR", labourCents: 1800, city: "Sevilla" });
    expect(priced.body.lat).toBeCloseTo(res.body.lat, 3);
    const moved = await agent.patch("/api/shop").send({ country: "US", city: "Portland", zip: "97214" });
    expect(moved.body).toMatchObject({ country: "US", state: "OR", lat: null, lng: null });
  });
});

describe("players outside the US", () => {
  it("stores country and language at sign-up; old-style sign-ups stay American", async () => {
    const legacy = await signUp();
    expect((await legacy.agent.get("/api/auth/me")).body).toMatchObject({ country: "US", locale: null });
    expect((await storage.getUserById(legacy.user.id))!.country).toBeNull();

    const app = await getApp();
    const agent = request.agent(app);
    const res = await agent
      .post("/api/auth/signup")
      .set("X-Forwarded-For", "10.250.0.1")
      .send({ email: `uk${Date.now()}@example.com`, password: "correct-horse", firstName: "Ada", lastName: "L", country: "GB", locale: "en" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ country: "GB", locale: "en" });
    const bad = await request(app).post("/api/auth/signup").set("X-Forwarded-For", "10.250.0.2").send({ email: `x${Date.now()}@example.com`, password: "correct-horse", firstName: "A", lastName: "B", country: "ZZ" });
    expect(bad.status).toBe(400);
  });

  it("saves a home area in the player's country and clears it when they change country", async () => {
    const { agent, user } = await signUp();
    const de = await agent.patch("/api/account/location").send({ text: "München", country: "DE" });
    expect(de.status).toBe(200);
    expect(de.body).toMatchObject({ homeCity: "München", country: "DE", homeZip: null });
    const withPostcode = await agent.patch("/api/account/location").send({ text: "80331 München", country: "DE" });
    expect(withPostcode.body).toMatchObject({ homeCity: "München", homeZip: "80331" });
    const [ev] = await db.select().from(activityEvents).where(and(eq(activityEvents.userId, user.id), eq(activityEvents.kind, "location_set"))).orderBy(activityEvents.id);
    expect(ev.country).toBe("DE");

    const prefs = await agent.patch("/api/account/preferences").send({ country: "FR", locale: "fr" });
    expect(prefs.body).toMatchObject({ country: "FR", locale: "fr" });
    expect((await agent.get("/api/account/location")).body).toMatchObject({ homeCity: null, country: "FR" });
    // French message for a place that isn't in France.
    const miss = await agent.patch("/api/account/location").send({ text: "Qqqqqqville" });
    expect(miss.status).toBe(400);
    expect(miss.body.message).toMatch(/France/);
  });

  it("finds stringers near a town in the chosen country, and the US by default", async () => {
    const gb = await shopOwner({ country: "GB", city: "Liverpool", zip: "L1 8JQ" });
    const ny = await shopOwner({ city: "Liverpool", state: "NY", zip: "13088" });
    const app = await getApp();

    const inGb = (await request(app).get("/api/stringers/nearby?q=Liverpool&country=GB")).body;
    const gbIds = inGb.results.filter((r: { kind: string }) => r.kind === "shop").map((r: { shop: { id: number } }) => r.shop.id);
    expect(gbIds).toContain(gb.res.body.id);
    expect(gbIds).not.toContain(ny.res.body.id);
    expect(inGb.origin).toMatchObject({ label: "Liverpool, United Kingdom", country: "GB", unit: "mi", saveAs: "Liverpool" });

    // No country: the US, exactly as before 10IS went worldwide.
    const inUs = (await request(app).get("/api/stringers/nearby?q=Liverpool")).body;
    const usIds = inUs.results.filter((r: { kind: string }) => r.kind === "shop").map((r: { shop: { id: number } }) => r.shop.id);
    expect(usIds).toContain(ny.res.body.id);
    expect(usIds).not.toContain(gb.res.body.id);
    expect(inUs.origin).toMatchObject({ label: "Liverpool, NY", country: "US", unit: "mi" });

    // Spanish label for a player browsing in Spanish, km in Spain.
    await shopOwner({ country: "ES", city: "Sevilla" });
    const es = (await request(app).get("/api/stringers/nearby?q=Sevilla&country=ES").set("Accept-Language", "es-ES,es;q=0.9")).body;
    expect(es.origin).toMatchObject({ label: "Sevilla, España", unit: "km" });
  });

  it("ranks by distance only, in every country: a paid shop never jumps a nearer free one", async () => {
    const near = await shopOwner({ country: "GB", city: "Manchester" });
    const far = await shopOwner({ country: "GB", city: "Stockport" });
    await db.update(shops).set({ plan: "pro" }).where(eq(shops.id, far.res.body.id));
    const list = (await request(await getApp()).get("/api/stringers/nearby?q=Manchester&country=GB")).body.results;
    const ids = list.map((r: { shop?: { id: number } }) => r.shop?.id);
    expect(ids.indexOf(near.res.body.id)).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf(near.res.body.id)).toBeLessThan(ids.indexOf(far.res.body.id));
  });

  it("a player in a country with no stringers on 10IS still gets an answer, not an error", async () => {
    const r = await request(await getApp()).get("/api/stringers/nearby?q=Reykjavik&country=IS");
    expect(r.status).toBe(200);
    expect(r.body.results).toEqual([]);
    expect(r.body.origin.country).toBe("IS");
  });

  it("an invite from a UK search pre-fills the shop's country", async () => {
    const p = await signUp();
    const saved = (await p.agent.post("/api/stringers/saved").send({ stringerName: "Bold Street Strings", stringerAddress: "12 Bold St, Liverpool L1 4DS, UK" })).body;
    const inv = (await p.agent.post(`/api/stringers/saved/${saved.id}/invite`)).body;
    const pub = (await request(await getApp()).get(`/api/invites/${inv.code}`)).body;
    expect(pub).toMatchObject({ country: "GB", city: "Liverpool", zip: "L1 4DS", address: "12 Bold St" });
  });
});

describe("booking prices", () => {
  it("never adds a US-dollar string price to a shop that prices in pounds or euros", () => {
    const str = { setPriceCents: 1800 } as Parameters<typeof priceFor>[1];
    expect(priceFor({ labourCents: 2000, rushCents: 1000 }, str, { rush: false, supplies: false })).toBe(3800);
    expect(priceFor({ labourCents: 2000, rushCents: 1000, currency: "USD" }, str, { rush: true, supplies: false })).toBe(4800);
    expect(priceFor({ labourCents: 1500, rushCents: 800, currency: "GBP" }, str, { rush: false, supplies: false })).toBe(1500);
    expect(priceFor({ labourCents: 1500, rushCents: 800, currency: "EUR" }, str, { rush: true, supplies: false })).toBe(2300);
  });
});

describe("places near a border and postcodes on their own", () => {
  it("'use my location' just across the border stays in that country, and US cities stay American", async () => {
    const { nearestPlaceAnywhere } = await import("../server/geo");
    const at = (lat: number, lng: number) => {
      const p = nearestPlaceAnywhere(lat, lng);
      return p && `${p.city}|${p.country}`;
    };
    // Each of these used to land on the nearest US ZIP across the border.
    expect(at(43.65, -79.38)).toMatch(/\|CA$/); // Toronto
    expect(at(49.28, -123.12)).toMatch(/\|CA$/); // Vancouver
    expect(at(45.5, -73.57)).toMatch(/\|CA$/); // Montreal
    expect(at(32.51, -117.04)).toMatch(/\|MX$/); // Tijuana
    // Border cities on the US side stay in the US.
    expect(at(42.33, -83.05)).toMatch(/\|US$/); // Detroit
    expect(at(32.72, -117.16)).toMatch(/\|US$/); // San Diego
    expect(at(47.61, -122.33)).toMatch(/\|US$/); // Seattle
  });

  it("a UK postcode on its own asks for the town when it can't be placed, and works with the town after it", async () => {
    const { agent } = await signUp();
    const alone = await agent.patch("/api/account/location").send({ text: "L1 8JQ", country: "GB" });
    expect(alone.status).toBe(400);
    expect(alone.body.message).toContain("L1 8JQ");
    expect(alone.body.message).toMatch(/town/i);
    const withTown = await agent.patch("/api/account/location").send({ text: "L1 8JQ, Liverpool", country: "GB" });
    expect(withTown.status).toBe(200);
    expect(withTown.body).toMatchObject({ homeCity: "Liverpool", homeZip: "L1 8JQ", country: "GB" });
  });

  it("with a Google key, a postcode on its own is placed at its nearest town", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "test-key";
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push(String(init?.body ?? url));
      // Liverpool city centre, as Places would return it for L1 8JQ.
      return new Response(JSON.stringify({ places: [{ id: "p1", displayName: { text: "L1 8JQ" }, location: { latitude: 53.4048, longitude: -2.9823 } }], results: [{ place_id: "p1", name: "L1 8JQ", geometry: { location: { lat: 53.4048, lng: -2.9823 } } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    try {
      const { agent } = await signUp();
      const res = await agent.patch("/api/account/location").send({ text: "l18jq", country: "GB" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ homeCity: "Liverpool", homeZip: "L1 8JQ", country: "GB" });
      expect(calls.some((c) => c.includes("L1 8JQ"))).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("city pages outside the US", () => {
  const TEMPLATE = fs.readFileSync(path.resolve(__dirname, "../client/index.html"), "utf8");
  async function web() {
    const site = express();
    site.use(await getApp());
    site.use("*", seoHtml(async () => TEMPLATE));
    return site;
  }

  it("serves /gb/stringers/liverpool with its own title, lowercases it, and lists it in the sitemap", async () => {
    await shopOwner({ country: "GB", city: "Liverpool", zip: "L2 2DP" });
    const site = await web();
    const page = await request(site).get("/gb/stringers/liverpool").set("User-Agent", "Googlebot/2.1");
    expect(page.status).toBe(200);
    expect(page.text).toContain("Tennis racket stringing in Liverpool, United Kingdom");
    expect(page.text).toContain('<link rel="canonical" href="https://10is.app/gb/stringers/liverpool"');
    expect(page.text).toMatch(/labour from £15/);
    const upper = await request(site).get("/GB/stringers/Liverpool");
    expect(upper.status).toBe(301);
    expect(upper.headers.location).toBe("/gb/stringers/liverpool");
    expect(await sitemapUrls()).toContain("/gb/stringers/liverpool");
    expect((await request(site).get("/zz/stringers/nowhere").set("User-Agent", "Googlebot/2.1")).status).toBe(404);
  });
});

describe("the deploy can't delete data", () => {
  it("the worldwide migration only adds nullable columns", () => {
    const sql = fs.readFileSync(path.resolve(__dirname, "../migrations/0010_worldwide.sql"), "utf8");
    const statements = sql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
    expect(statements.length).toBe(7);
    for (const st of statements) {
      expect(st).toMatch(/^ALTER TABLE "\w+" ADD COLUMN "\w+" (text|double precision);$/);
      expect(st).not.toMatch(/DROP|RENAME|NOT NULL|DEFAULT|UNIQUE|TYPE/i);
    }
  });
});
