import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, makeBrand, request } from "./helpers";
import { db } from "../server/db";
import { strings } from "../shared/schema";
import { isHeviniShop } from "../shared/perk";

/**
 * Hevini Sporting owns 10IS and runs hevini.com. The member perk sells 10IS; it must never buy
 * Hevini a better spot in what 10IS recommends.
 */
describe("Hevini gets no special treatment in recommendations", () => {
  it("recognises Hevini's own shops, and nothing that merely looks like them", () => {
    expect(isHeviniShop("https://hevini.com")).toBe(true);
    expect(isHeviniShop("https://www.hevini.com/collections/rackets")).toBe(true);
    expect(isHeviniShop("hevinisporting.com")).toBe(true);
    expect(isHeviniShop("https://hevini.com.evil.net")).toBe(false);
    expect(isHeviniShop("https://nothevini.com")).toBe(false);
    expect(isHeviniShop(null)).toBe(false);
  });

  it("labels Hevini's offer as our own shop and keeps it in plain price order", async () => {
    const app = await getApp();
    const [s] = await db.select().from(strings).where(eq(strings.model, "NXT"));
    const hevini = await makeBrand({ kind: "retailer", verified: true, website: "https://hevini.com" });
    const other = await makeBrand({ kind: "retailer", verified: true, website: "https://cheap-strings.example.com" });
    expect((await hevini.agent.post("/api/brand/offers").send({ stringId: s.id, priceCents: 2100, url: "https://hevini.com/products/nxt" })).status).toBe(201);
    expect((await other.agent.post("/api/brand/offers").send({ stringId: s.id, priceCents: 1700, url: "https://cheap-strings.example.com/nxt" })).status).toBe(201);

    const offers = (await request(app).get(`/api/strings/${s.id}`)).body.offers as Array<{ retailer: string; ownShop: boolean; priceCents: number }>;
    const mine = offers.filter((o) => [hevini.brand.name, other.brand.name].includes(o.retailer));
    // Cheaper shop first, even though Hevini owns 10IS.
    expect(mine.map((o) => o.retailer)).toEqual([other.brand.name, hevini.brand.name]);
    expect(mine.find((o) => o.retailer === hevini.brand.name)!.ownShop).toBe(true);
    expect(mine.find((o) => o.retailer === other.brand.name)!.ownShop).toBe(false);
    // The website itself isn't sent to the browser.
    expect(offers[0]).not.toHaveProperty("website");
  });

  it("Hevini can't buy the sponsored slot", async () => {
    await getApp();
    const { liveCampaigns } = await import("../server/routes/marketplace");
    const hevini = await makeBrand({ verified: true, website: "https://hevini.com" });
    const other = await makeBrand({ verified: true, website: "https://strings.example.com" });
    const ids: number[] = [];
    for (const b of [hevini, other]) {
      const s = await b.agent.post("/api/brand/strings").send({ model: `Poly ${b.brand.id}`, family: "polyester", gauges: "16", setPriceCents: 1500 });
      expect(s.status).toBe(201);
      const c = await b.agent.post("/api/brand/campaigns").send({ stringId: s.body.id, name: "x", headline: "Try it", cpcCents: 500, monthlyBudgetCents: 10000 });
      expect(c.status).toBe(201);
      ids.push(c.body.id);
    }
    const served = (await liveCampaigns()).map((c) => c.id);
    expect(served).not.toContain(ids[0]);
    expect(served).toContain(ids[1]);
  });

  it("the AI pick, the sponsored slot and the shop order never mention Hevini or a player's plan perk", () => {
    const root = path.resolve(__dirname, "..");
    for (const file of ["server/recommend-engine.ts", "server/routes/recommend.ts", "shared/sponsor-fit.ts"]) {
      const src = fs.readFileSync(path.join(root, file), "utf8");
      expect(src, file).not.toMatch(/hevini/i);
      expect(src, file).not.toMatch(/perk|discountCodes|isHeviniShop/);
    }
  });
});
