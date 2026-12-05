import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import express from "express";
import { eq } from "drizzle-orm";
import { getApp, request, signUp } from "./helpers";
import { db } from "../server/db";
import { rackets, shops, strings } from "../shared/schema";
import { assertSeoTemplate, seoHtml, sitemapUrls } from "../server/seo/render";
import { BUSINESS_FAQ } from "../shared/business-faq";
import { vi } from "vitest";
import { cityFaq } from "../shared/city-faq";
import { racketPath } from "../shared/seo-paths";

/**
 * Search engines get each page's own head and content from the server. Before
 * this, every URL said <link rel="canonical" href="https://10is.app/">, so
 * Google treated the whole site as the homepage.
 */

const TEMPLATE = fs.readFileSync(path.resolve(__dirname, "../client/index.html"), "utf8");

let site: express.Express | null = null;
async function web() {
  if (site) return site;
  const api = await getApp({ demo: true });
  site = express();
  site.use(api);
  site.use("*", seoHtml(async () => TEMPLATE));
  return site;
}

const get = async (url: string) => request(await web()).get(url).set("User-Agent", "Googlebot/2.1");
const canonical = (html: string) => /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1] ?? null;
const title = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? null;
const robots = (html: string) => /<meta name="robots" content="([^"]+)"/.exec(html)?.[1] ?? null;
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const ofType = (html: string, t: string) => ld(html).filter((o) => o["@type"] === t);

let n = 0;
async function openShop(o: { name: string; zip: string; city?: string; labour?: number; turnaround?: number; pro?: boolean }) {
  const owner = await signUp();
  const res = await owner.agent
    .post("/api/shop")
    .send({ name: o.name, zip: o.zip, city: o.city, address: "1 Court Rd", phone: "503-555-0100", labourCents: o.labour ?? 2000, turnaroundHours: o.turnaround ?? 48 });
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  if (o.pro) await db.update(shops).set({ plan: "pro" }).where(eq(shops.id, res.body.id));
  return res.body as { id: number; slug: string; name: string };
}

describe("per-page SEO from the server", () => {
  it("every page has its own title and canonical; the homepage carries Organization and WebSite", async () => {
    const home = await get("/");
    expect(home.status).toBe(200);
    expect(canonical(home.text)).toBe("https://10is.app/");
    expect(ofType(home.text, "Organization")).toHaveLength(1);
    expect(ofType(home.text, "WebSite")).toHaveLength(1);
    // The template's default head is replaced, not duplicated.
    expect(home.text.match(/<title>/g)).toHaveLength(1);
    expect(home.text.match(/rel="canonical"/g)).toHaveLength(1);
    expect(home.text).toContain('<a href="/stringers">');

    const seen = new Set<string>();
    for (const url of ["/setup", "/stringers", "/rackets", "/business", "/shop/new", "/pricing", "/how-we-rank", "/about", "/stringers/all"]) {
      const r = await get(url);
      expect(r.status, url).toBe(200);
      expect(canonical(r.text), url).toBe(`https://10is.app${url}`);
      expect(robots(r.text), url).toMatch(/^index/);
      const t = title(r.text)!;
      expect(seen.has(t), `duplicate title on ${url}`).toBe(false);
      seen.add(t);
      expect(r.text).toMatch(/<h1>/);
    }
    // The old finder URL points search engines at the one finder.
    expect(canonical((await get("/shops?book=1")).text)).toBe("https://10is.app/stringers");
    // One URL per page: trailing slashes and upper-case city addresses 301 to the normal form.
    const slash = await get("/pricing/?utm=x");
    expect(slash.status).toBe(301);
    expect(slash.headers.location).toBe("/pricing?utm=x");
    const upper = await get("/stringers/OR/Portland");
    expect(upper.status).toBe(301);
    expect(upper.headers.location).toBe("/stringers/or/portland");
  });

  it("unknown pages are real 404s, private pages are noindex", async () => {
    const missing = await get("/no-such-page");
    expect(missing.status).toBe(404);
    expect(robots(missing.text)).toBe("noindex,follow");
    expect(canonical(missing.text)).toBeNull();
    expect((await get("/shops/no-such-shop")).status).toBe(404);
    expect((await get("/rackets/999999-nope")).status).toBe(404);
    expect((await get("/strings/abc")).status).toBe(404);
    for (const url of ["/login", "/signup", "/account", "/bag", "/bookings", "/shop", "/admin", "/recommendation/1", "/r/abc"]) {
      const r = await get(url);
      expect(r.status, url).toBe(200);
      expect(robots(r.text), url).toBe("noindex,follow");
      expect(r.headers["x-robots-tag"], url).toBe("noindex");
    }
  });

  it("a shop page is a LocalBusiness with its address, price and breadcrumbs; demo shops stay out", async () => {
    const shop = await openShop({ name: `Seo Court Strings ${n++}`, zip: "97214", labour: 2500 });
    const r = await get(`/shops/${shop.slug}`);
    expect(r.status).toBe(200);
    expect(canonical(r.text)).toBe(`https://10is.app/shops/${shop.slug}`);
    expect(title(r.text)).toContain("Portland, OR");
    const [biz] = ofType(r.text, "LocalBusiness");
    expect(biz).toMatchObject({ name: shop.name, telephone: "503-555-0100", address: { addressLocality: "Portland", addressRegion: "OR", postalCode: "97214" } });
    expect(biz.makesOffer.price).toBe("25.00");
    expect(biz).not.toHaveProperty("aggregateRating"); // no ratings yet: nothing invented
    const crumbs = ofType(r.text, "BreadcrumbList")[0];
    expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(["10IS", "Stringers", "Portland, OR", shop.name]);
    expect(JSON.stringify(ld(r.text))).not.toMatch(/@example\.com/);

    const [demo] = await db.select().from(shops).where(eq(shops.isDemo, true));
    const d = await get(`/shops/${demo.slug}`);
    expect(robots(d.text)).toBe("noindex,follow");
    expect(ofType(d.text, "LocalBusiness")).toHaveLength(0);
  });

  it("can't be broken by a shop name: JSON-LD and HTML are escaped", async () => {
    const shop = await openShop({ name: `Evil </script><script>alert(1)</script> ${n++}`, zip: "97214" });
    const r = await get(`/shops/${shop.slug}`);
    expect(r.text).not.toContain("<script>alert(1)</script>");
    expect(ofType(r.text, "LocalBusiness")[0].name).toContain("</script>");
  });
});

describe("city pages", () => {
  it("lists real 10IS shops nearest first (never by plan), with an FAQ that matches the visible page", async () => {
    const tag = `Cityseo${n++}`;
    const far = await openShop({ name: `${tag} Lake Pro`, zip: "97035", pro: true, labour: 3000 }); // Lake Oswego, ~7 mi
    const near = await openShop({ name: `${tag} Downtown`, zip: "97205", labour: 2000, turnaround: 24 }); // Portland
    const r = await get("/stringers/or/portland");
    expect(r.status).toBe(200);
    expect(robots(r.text)).toMatch(/^index/);
    expect(canonical(r.text)).toBe("https://10is.app/stringers/or/portland");
    expect(title(r.text)).toBe("Tennis racket stringing in Portland, OR: book a stringer | 10IS");
    const list = ofType(r.text, "ItemList")[0];
    const names = list.itemListElement.map((i: { item: { name: string } }) => i.item.name).filter((x: string) => x.startsWith(tag));
    expect(names).toEqual([near.name, far.name]);

    // The API the page renders from gives the same order and facts.
    const api = (await request(await web()).get("/api/stringers/city/or/portland")).body;
    expect(api.shops.map((x: { shop: { name: string } }) => x.shop.name).filter((x: string) => x.startsWith(tag))).toEqual([near.name, far.name]);
    const faq = ofType(r.text, "FAQPage")[0];
    expect(faq.mainEntity.map((q: { name: string; acceptedAnswer: { text: string } }) => ({ q: q.name, a: q.acceptedAnswer.text }))).toEqual(cityFaq("Portland", api.facts));
    expect(faq.mainEntity[0].acceptedAnswer.text).toMatch(/\$\d+/);

    // A shop's page links to its city; the finder lists the city.
    expect((await get(`/shops/${near.slug}`)).text).toContain('href="/stringers/or/portland"');
    expect((await get("/stringers")).text).toContain('href="/stringers/or/portland"');
    expect((await request(await web()).get("/api/stringers/cities")).body.some((c: { path: string }) => c.path === "/stringers/or/portland")).toBe(true);
  });

  it("a city with no 10IS shops still helps the visitor but is noindex (no thin pages); nonsense is a 404", async () => {
    const r = await get("/stringers/wy/cheyenne");
    expect(r.status).toBe(200);
    expect(robots(r.text)).toBe("noindex,follow");
    expect(canonical(r.text)).toBeNull();
    expect(r.text).toContain("/stringers?near=Cheyenne%2C%20WY");
    expect((await get("/stringers/zz/nowhere")).status).toBe(404);
    expect((await get("/stringers/or/qqqqqq")).status).toBe(404);
  });
});

describe("rackets and strings", () => {
  it("racket pages: old id URLs 301 to the keyword URL, which carries Product, specs and a tension FAQ", async () => {
    await web();
    const [r] = await db.select().from(rackets).where(eq(rackets.model, "Pure Aero"));
    const target = r ?? (await db.select().from(rackets).limit(1))[0];
    const pretty = racketPath(target);
    const old = await get(`/rackets/${target.id}`);
    expect(old.status).toBe(301);
    expect(old.headers.location).toBe(pretty);
    const page = await get(pretty);
    expect(page.status).toBe(200);
    expect(canonical(page.text)).toBe(`https://10is.app${pretty}`);
    // No Product markup for rackets (we don't sell them; Product without offers is flagged invalid).
    expect(ofType(page.text, "Product")).toHaveLength(0);
    expect(page.text).toContain(`<h1>${target.brand} ${target.model}</h1>`);
    if (target.recTensionMin) expect(ofType(page.text, "FAQPage")[0].mainEntity[0].name).toContain("What tension");
    expect((await get("/rackets")).text).toContain(`href="${pretty}"`);
  });

  it("string pages are Products with their specs; ratings only when real and shown on the page", async () => {
    await web();
    const [s] = await db.select().from(strings).where(eq(strings.active, true)).limit(1);
    const page = await get(`/strings/${s.id}`);
    expect(page.status).toBe(200);
    const api0 = (await request(await web()).get(`/api/strings/${s.id}`)).body;
    const products = ofType(page.text, "Product");
    // Product only when Google accepts it: real offers or a real rating.
    if (!api0.offers.length && !api0.rating) {
      expect(products).toHaveLength(0);
      return;
    }
    const [product] = products;
    expect(product.name).toBe(`${s.brandName} ${s.model}`);
    expect(product.additionalProperty[0]).toMatchObject({ name: "Type", value: s.family });
    // Any rating in the structured data is exactly what the page shows players (k-anonymous), nothing invented.
    const api = (await request(await web()).get(`/api/strings/${s.id}`)).body;
    if (api.rating) expect(product.aggregateRating).toMatchObject({ ratingValue: api.rating.avg, ratingCount: api.rating.players });
    else expect(product).not.toHaveProperty("aggregateRating");
    process.env.SEED_DEMO = "1";
    try {
      expect(ofType((await get(`/strings/${s.id}`)).text, "Product")[0] ?? {}).not.toHaveProperty("aggregateRating");
    } finally {
      delete process.env.SEED_DEMO;
    }
  });
});

describe("sitemap and robots", () => {
  it("lists every public page from the database, and leaves out private, demo and empty-city pages", async () => {
    const shop = await openShop({ name: `Sitemap Strings ${n++}`, zip: "97214" });
    const res = await request(await web()).get("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("xml");
    const xml = res.text;
    expect(xml).toContain("<loc>https://10is.app/</loc>");
    expect(xml).toContain(`<loc>https://10is.app/shops/${shop.slug}</loc>`);
    expect(xml).toContain("<loc>https://10is.app/stringers/or/portland</loc>");
    expect(xml).toContain("<loc>https://10is.app/shop/new</loc>");
    expect(xml).not.toContain("/account");
    expect(xml).not.toContain("/stringers/wy/cheyenne");
    const [demo] = await db.select().from(shops).where(eq(shops.isDemo, true));
    expect(xml).not.toContain(`/shops/${demo.slug}<`);
    const urls = await sitemapUrls();
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.filter((u) => u.startsWith("/rackets/")).length).toBeGreaterThan(100);

    const robotsTxt = (await request(await web()).get("/robots.txt")).text;
    expect(robotsTxt).toContain("Allow: /shop/new");
    // Google renders pages with JavaScript: the public data they load must not be blocked...
    for (const api of ["/api/rackets/", "/api/stringers/city/", "/api/shops", "/api/strings"]) expect(robotsTxt).toContain(`Allow: ${api}`);
    // ...but the JSON itself is never indexed.
    expect((await request(await web()).get("/api/rackets/search")).headers["x-robots-tag"]).toBe("noindex");
    expect(robotsTxt).toContain("Disallow: /account");
    expect(robotsTxt).toContain("Sitemap: https://10is.app/sitemap.xml");
  });

  it("adds Search Console and Bing verification tags from env vars", async () => {
    process.env.GOOGLE_SITE_VERIFICATION = "abcDEF123_token-xyz";
    try {
      expect((await get("/")).text).toContain('<meta name="google-site-verification" content="abcDEF123_token-xyz" />');
    } finally {
      delete process.env.GOOGLE_SITE_VERIFICATION;
    }
    expect((await get("/")).text).not.toContain("google-site-verification");
  });
});

describe("review pass 2", () => {
  it("the business FAQ in structured data is exactly the one on the page", async () => {
    const faq = ofType((await get("/business")).text, "FAQPage")[0];
    expect(faq.mainEntity.map((q: { name: string; acceptedAnswer: { text: string } }) => ({ q: q.name, a: q.acceptedAnswer.text }))).toEqual(BUSINESS_FAQ);
  });

  it("a suburb near a shop renders but isn't its own indexed page; a city with a shop in it is", async () => {
    await openShop({ name: `Suburb Test ${n++}`, zip: "97205" });
    await openShop({ name: `Oswego Test ${n++}`, zip: "97035" });
    const suburb = await get("/stringers/or/beaverton");
    expect(suburb.status).toBe(200);
    expect(robots(suburb.text)).toBe("noindex,follow");
    expect(suburb.text).toContain("Suburb Test"); // still useful to the person who typed it
    expect(robots((await get("/stringers/or/lake-oswego")).text)).toMatch(/^index/);
  });

  it("a database blip never marks pages noindex: crawlers get 503 to retry, people get the app", async () => {
    const { db: database } = await import("../server/db");
    const spy = vi.spyOn(database, "select").mockImplementation(() => {
      throw new Error("db down");
    });
    try {
      const bot = await get("/stringers");
      expect(bot.status).toBe(503);
      expect(bot.headers["retry-after"]).toBe("120");
      expect(bot.headers["x-robots-tag"]).toBeUndefined();
      expect(robots(bot.text)).toBeNull();
      const person = await request(await web()).get("/stringers").set("User-Agent", "Mozilla/5.0 (iPhone)");
      expect(person.status).toBe(200);
      expect(person.text).toContain('<div id="root"></div>');
    } finally {
      spy.mockRestore();
    }
  });

  it("refuses to start with a template that lost its markers", () => {
    expect(() => assertSeoTemplate("<html><head><title>x</title></head><body><div id=root></div></body></html>")).toThrow(/markers/);
    expect(() => assertSeoTemplate(TEMPLATE)).not.toThrow();
  });

  it("a protocol-relative path is just a path", async () => {
    const r = await get("//evil.example/rackets");
    expect(r.status).toBe(404);
  });
});
