import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import express from "express";
import { eq } from "drizzle-orm";
import { getApp, request, signUp, makeShop } from "./helpers";
import { db } from "../server/db";
import { bookings, strings } from "../shared/schema";
import { seoHtml, sitemapUrls } from "../server/seo/render";
import { GUIDES, guideFaq, rankForGuide } from "../shared/string-guides";
import { FREQUENCY_FAQ, TENSION_FAQ, lbsToKg, recommendTension, restringFrequency } from "../shared/tools";
import { detectMaterial, restringIntervalDays } from "../shared/reminders";
import { runPickupReminders, readySince } from "../server/email/pickup";
import type { OutgoingEmail } from "../server/email/send";

/** What we added after looking at competitors: more strings, string guides, free calculators, pickup nudges. */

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
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const ofType = (html: string, t: string) => ld(html).filter((o) => o["@type"] === t);

describe("string catalogue", () => {
  it("covers the strings players ask for, and a string with no confirmed price never inflates a booking estimate", async () => {
    await getApp();
    const all = await db.select().from(strings).where(eq(strings.active, true));
    expect(all.length).toBeGreaterThanOrEqual(65);
    for (const name of ["Babolat RPM Rough", "Yonex Poly Tour Rev", "Gamma Moto", "Wilson Sensation", "Kirschbaum Max Power"]) {
      expect(all.some((s) => `${s.brandName} ${s.model}` === name), name).toBe(true);
    }
    const moto = all.find((s) => s.model === "Moto")!;
    expect(moto.setPriceCents).toBeNull();
    const { agent: shopAgent, shop } = await makeShop();
    void shopAgent;
    const p = await signUp();
    const racket = (await p.agent.post("/api/bag/rackets").send({ nickname: "Main" })).body;
    const b = await p.agent.post(`/api/shops/${shop.slug}/bookings`).send({ savedRacketId: racket.id, stringId: moto.id, dropOffAt: new Date(Date.now() + 86_400_000).toISOString() });
    expect(b.status).toBe(201);
    expect(b.body.priceCents).toBe(2000); // labour only; the shop prices the string
  });
});

describe("tension calculator", () => {
  it("follows stated stringer rules of thumb", () => {
    const base = { min: 50, max: 60, goal: "balanced" as const, swing: "medium" as const, armPain: false };
    const multi = recommendTension({ ...base, string: "multifilament" });
    expect(multi).toMatchObject({ mains: 55, crosses: 55 });
    const poly = recommendTension({ ...base, string: "polyester" });
    expect(poly).toMatchObject({ mains: 51, crosses: 49 });
    expect(recommendTension({ ...base, string: "polyester", armPain: true, goal: "power", swing: "slow" }).mains).toBe(46);
    // Never far outside the printed range.
    expect(recommendTension({ ...base, string: "polyester", armPain: true, goal: "power", swing: "slow", min: 55, max: 57 }).mains).toBe(50);
    expect(recommendTension({ ...base, string: "multifilament", goal: "control", swing: "fast", min: 50, max: 52 }).mains).toBe(52);
    // Missing or silly ranges fall back to 50–60.
    expect(recommendTension({ ...base, string: "multifilament", min: null, max: null }).range).toEqual({ min: 50, max: 60 });
    expect(recommendTension({ ...base, string: "multifilament", min: 5, max: 500 }).range).toEqual({ min: 50, max: 60 });
    expect(poly.reasons.join(" ")).toMatch(/4 lbs lower/);
    expect(lbsToKg(52)).toBe(23.6);
  });

  it("restring frequency uses the same maths as the app's reminders", () => {
    const r = restringFrequency({ hoursPerWeek: 3, string: "polyester" });
    expect(r.days).toBe(restringIntervalDays({ hoursPerWeek: 3, mains: "polyester" }));
    expect(r.weeks).toBe(7);
    expect(restringFrequency({ hoursPerWeek: 3, string: "multifilament" }).weeks).toBe(13);
    expect(restringFrequency({ hoursPerWeek: 0, string: "polyester" }).days).toBeGreaterThan(0);
  });
});

describe("string guides and tool pages", () => {
  it("each guide ranks by 10IS ratings only, and the page's structured data matches the list and FAQ people see", async () => {
    const all = (await request(await web()).get("/api/strings")).body;
    for (const g of GUIDES) {
      const res = await request(await web()).get(`/strings/best/${g.slug}`);
      expect(res.status, g.slug).toBe(200);
      const top = rankForGuide(all, g.key);
      expect(top.length).toBeGreaterThanOrEqual(5);
      const list = ofType(res.text, "ItemList")[0];
      expect(list.itemListElement.map((i: { name: string }) => i.name)).toEqual(top.map((s: { brandName: string; model: string }) => `${s.brandName} ${s.model}`));
      // Sorted by the guide's rating, best first.
      const scores = top.map((s) => s[g.key] as number);
      expect([...scores].sort((a, b) => b - a)).toEqual(scores);
      const faq = ofType(res.text, "FAQPage")[0];
      expect(faq.mainEntity.map((q: { name: string; acceptedAnswer: { text: string } }) => ({ q: q.name, a: q.acceptedAnswer.text }))).toEqual(guideFaq(g, top));
    }
    expect((await request(await web()).get("/strings/best/nope")).status).toBe(404);
  });

  it("/strings lists every string; old string pages still work", async () => {
    const res = await request(await web()).get("/strings");
    expect(res.status).toBe(200);
    expect(/rel="canonical" href="https:\/\/10is.app\/strings"/.test(res.text)).toBe(true);
    const [s] = await db.select().from(strings).limit(1);
    expect(res.text).toContain(`href="/strings/${s.id}"`);
    expect((await request(await web()).get(`/strings/${s.id}`)).status).toBe(200);
  });

  it("the calculators are indexable with their own FAQ", async () => {
    for (const [url, faq] of [["/tools/string-tension", TENSION_FAQ], ["/tools/restring-frequency", FREQUENCY_FAQ]] as const) {
      const res = await request(await web()).get(url);
      expect(res.status).toBe(200);
      const got = ofType(res.text, "FAQPage")[0].mainEntity.map((q: { name: string; acceptedAnswer: { text: string } }) => ({ q: q.name, a: q.acceptedAnswer.text }));
      expect(got).toEqual(faq);
    }
    const urls = await sitemapUrls();
    for (const u of ["/strings", "/strings/best/arm-comfort", "/tools/string-tension", "/tools/restring-frequency"]) expect(urls).toContain(u);
  });
});

describe("uncollected racket nudge", () => {
  async function readyBooking(daysAgo: number) {
    const { shop } = await makeShop();
    const p = await signUp();
    const racket = (await p.agent.post("/api/bag/rackets").send({ nickname: "Match" })).body;
    const b = (await p.agent.post(`/api/shops/${shop.slug}/bookings`).send({ savedRacketId: racket.id, dropOffAt: new Date(Date.now() + 86_400_000).toISOString() })).body;
    const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    await db.update(bookings).set({ status: "ready", statusLog: [{ status: "requested", at }, { status: "ready", at }] }).where(eq(bookings.id, b.id));
    return { booking: b, player: p };
  }

  it("emails a player once when their racket has been ready for 3+ days, and never for fresh or collected ones", async () => {
    const old = await readyBooking(4);
    const fresh = await readyBooking(1);
    const collected = await readyBooking(6);
    await db.update(bookings).set({ status: "collected" }).where(eq(bookings.id, collected.booking.id));

    const mail: OutgoingEmail[] = [];
    const send = async (m: OutgoingEmail) => {
      mail.push(m);
    };
    await runPickupReminders({ send });
    const mine = mail.filter((m) => [old.player.email, fresh.player.email, collected.player.email].includes(m.to));
    expect(mine.map((m) => m.to)).toEqual([old.player.email]);
    expect(mine[0].subject).toContain("is waiting at");
    expect(mine[0].text).toContain("4 days ago");
    // A second run (or a second server) never sends it again.
    await runPickupReminders({ send });
    expect(mail.filter((m) => m.to === old.player.email)).toHaveLength(1);
  });

  it("reads when the job was marked ready", () => {
    expect(readySince([{ status: "ready", at: "2026-01-02T00:00:00Z" }, { status: "collected", at: "2026-01-05T00:00:00Z" }])?.toISOString()).toBe("2026-01-02T00:00:00.000Z");
    expect(readySince([{ status: "requested", at: "2026-01-02T00:00:00Z" }])).toBeNull();
  });
});

describe("review pass 2 fixes", () => {
  it("every catalogue string gets the right restring interval from its name", async () => {
    await getApp();
    const all = await db.select().from(strings).where(eq(strings.active, true));
    for (const s of all) {
      if (s.brandName === "Northline" || s.family === "hybrid") continue;
      const want = s.family === "polyester" || s.family === "co-polyester" ? "poly" : "soft";
      expect(detectMaterial(`${s.brandName} ${s.model}`), `${s.brandName} ${s.model}`).toBe(want);
    }
  });

  it("the tension calculator copes with ranges typed backwards or half-filled, and only calls sub-range normal for poly", () => {
    const base = { goal: "balanced" as const, swing: "medium" as const, armPain: false };
    expect(recommendTension({ ...base, string: "multifilament", min: 60, max: 50 }).range).toEqual({ min: 50, max: 60 });
    expect(recommendTension({ ...base, string: "multifilament", min: 62, max: null }).range).toEqual({ min: 62, max: 72 });
    expect(recommendTension({ ...base, string: "multifilament", min: null, max: 58 }).range).toEqual({ min: 48, max: 58 });
    const soft = recommendTension({ ...base, string: "multifilament", armPain: true, goal: "power", swing: "slow", min: 55, max: 56 });
    expect(soft.reasons.join(" ")).not.toMatch(/normal for poly/);
  });

  it("the cron endpoint runs the pickup nudge too, and a long-stale ready booking is left alone", async () => {
    process.env.CRON_SECRET = "test-cron";
    try {
      const res = await request(await getApp()).post("/api/cron/reminders").set("Authorization", "Bearer test-cron");
      expect(res.status).toBe(200);
      expect(res.body.pickup).toEqual(expect.objectContaining({ due: expect.any(Number) }));
    } finally {
      delete process.env.CRON_SECRET;
    }
    const { shop } = await makeShop();
    const p = await signUp();
    const racket = (await p.agent.post("/api/bag/rackets").send({ nickname: "Old" })).body;
    const b = (await p.agent.post(`/api/shops/${shop.slug}/bookings`).send({ savedRacketId: racket.id, dropOffAt: new Date(Date.now() + 86_400_000).toISOString() })).body;
    const at = new Date(Date.now() - 20 * 86_400_000).toISOString();
    await db.update(bookings).set({ status: "ready", statusLog: [{ status: "ready", at }] }).where(eq(bookings.id, b.id));
    const mail: OutgoingEmail[] = [];
    await runPickupReminders({ send: async (m) => void mail.push(m) });
    expect(mail.some((m) => m.to === p.email)).toBe(false);
  });
});
