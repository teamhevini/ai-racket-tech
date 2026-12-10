import fs from "fs";
import path from "path";
import express from "express";
import { describe, expect, it } from "vitest";
import { getApp, request } from "./helpers";
import { RACKET_CATALOG } from "../server/seed-data";
import { RACKET_EVIDENCE } from "../shared/racket-evidence";
import { MAKER_NOTES } from "../shared/maker-notes";
import { ATTRIBUTES, attachSimilar, buildProfile, confidenceFor, fitFor, keyOf, specEstimate, specBasis, twToFive, type ProfileRacket } from "../shared/racket-profile";
import { seoHtml } from "../server/seo/render";

const catalog: ProfileRacket[] = RACKET_CATALOG.map((r, i) => ({ id: i + 1, ...r })) as ProfileRacket[];
const find = (brand: string, model: string) => catalog.find((r) => r.brand === brand && r.model === model)!;
const evidenceFor = (r: { brand: string; model: string }) => RACKET_EVIDENCE.find((e) => keyOf(e) === keyOf(r)) ?? null;

describe("racket play profiles: every claim traces to a source or is marked estimated", () => {
  it("covers the popular frames, all of them in the catalog", () => {
    expect(RACKET_EVIDENCE.length).toBeGreaterThanOrEqual(30);
    const keys = new Set(RACKET_CATALOG.map(keyOf));
    for (const e of RACKET_EVIDENCE) expect(keys.has(keyOf(e)), `${e.brand} ${e.model}`).toBe(true);
  });

  it("every source has a link and a summary in our own words, and every line cites a real source", () => {
    for (const e of RACKET_EVIDENCE) {
      const ids = new Set(e.sources.map((s) => s.id));
      for (const s of e.sources) {
        expect(s.url, `${e.model} ${s.id}`).toMatch(/^https?:\/\//);
        expect(s.summary.length, `${e.model} ${s.id}`).toBeGreaterThan(10);
        expect(s.summary, `${e.model} ${s.id} quotes`).not.toMatch(/["“”]/);
        expect(s.summary.split(/\s+/).length, `${e.model} ${s.id}`).toBeLessThanOrEqual(40);
      }
      const lines = [...Object.values(e.plays), ...e.greatIf, ...e.skipIf].filter(Boolean);
      for (const l of lines) {
        expect(l!.sources.length, `${e.model}: ${l!.text}`).toBeGreaterThan(0);
        for (const id of l!.sources) expect(ids.has(id), `${e.model} cites ${id}`).toBe(true);
      }
      if (e.measured) expect(e.measured.source.url).toMatch(/^https?:\/\//);
    }
  });

  it("a line without a source is shown as estimated from specs", () => {
    const r = find("Hevini", "Solution 1");
    const p = buildProfile(r, evidenceFor(r), null);
    for (const l of [...Object.values(p.plays), ...p.greatIf, ...p.skipIf]) expect(l.estimated || l.sources.length > 0).toBe(true);
    for (const s of p.scores) if (s.sources === 0) expect(s.confidence).toBe("estimate");
  });

  it("says when sources disagree instead of claiming agreement", () => {
    expect(confidenceFor([])).toBe("estimate");
    expect(confidenceFor([4])).toBe("low");
    expect(confidenceFor([1, 5])).toBe("mixed");
    expect(confidenceFor([4, 4, 5])).toBe("high");
    expect(confidenceFor([3, 4])).toBe("medium");
  });

  it("converts Tennis Warehouse team scores onto the same 1–5 scale", () => {
    expect(twToFive(83)).toBe(3);
    expect(twToFive(89)).toBe(5);
    expect(twToFive(77)).toBe(1);
    expect(twToFive(null)).toBeNull();
  });
});

describe("Hevini gets no special treatment in the compare tool", () => {
  it("the same specs and evidence give the same scores whatever the brand", () => {
    const sol = find("Hevini", "Solution 1");
    const twin = { ...sol, id: 9999, brand: "Anybrand", model: "Twin" };
    const a = buildProfile(sol, evidenceFor(sol), null);
    const b = buildProfile(twin, evidenceFor(sol) ? { ...evidenceFor(sol)!, brand: "Anybrand", model: "Twin" } : null, null);
    expect(b.scores).toEqual(a.scores);
    expect(b.coverage).toBe(a.coverage);
  });

  it("the maker's own description is shown but never moves a score", () => {
    const sol = find("Hevini", "Solution 1");
    const maker = MAKER_NOTES.find((m) => keyOf(m) === keyOf(sol))!;
    expect(maker.label).toMatch(/Hevini/);
    expect(buildProfile(sol, evidenceFor(sol), maker).scores).toEqual(buildProfile(sol, evidenceFor(sol), null).scores);
  });

  it("says plainly that Solution 1 has little outside data", () => {
    const sol = find("Hevini", "Solution 1");
    const p = buildProfile(sol, evidenceFor(sol), null);
    expect(p.coverage).toBe("limited");
    expect(p.playSources).toBe(0);
  });

  it("only frames with real outside data are suggested as similar, for every brand alike", () => {
    const all = catalog.map((r) => buildProfile(r, evidenceFor(r), null));
    const withSimilar = attachSimilar(all, new Map(catalog.map((r) => [r.id, r])));
    const coverage = new Map(all.map((p) => [p.racketId, p.coverage]));
    for (const p of withSimilar) {
      expect(p.similar.length).toBeLessThanOrEqual(3);
      for (const s of p.similar) expect(coverage.get(s.racketId)).not.toBe("limited");
    }
  });

  it("'which suits me' ranks by score alone and keeps the player's order on a tie", () => {
    const sol = find("Hevini", "Solution 1");
    const twin = { ...sol, id: 9999, brand: "Anybrand", model: "Twin" };
    const ps = [buildProfile(twin, null, null), buildProfile(sol, null, null)];
    expect(fitFor(ps, ["comfort"]).map((f) => f.racketId)).toEqual([9999, sol.id]);
    expect(fitFor([...ps].reverse(), ["comfort"]).map((f) => f.racketId)).toEqual([sol.id, 9999]);
  });

  it("the scoring code and the compare page never name a brand", () => {
    const root = path.resolve(__dirname, "..");
    for (const file of ["shared/racket-profile.ts", "server/racket-profiles.ts", "server/routes/racket-profiles.ts"]) {
      const src = fs.readFileSync(path.join(root, file), "utf8").replace(/^\s*(\*|\/\/).*$/gm, "");
      expect(src, file).not.toMatch(/hevini|wilson|babolat|"Head"|yonex/i);
    }
    const page = fs.readFileSync(path.join(root, "client/src/pages/RacketCompare.tsx"), "utf8").replace(/^\s*(\*|\/\/|\/\*\*).*$/gm, "");
    // The only Hevini mention is the disclosure in "How these scores work".
    expect(page.match(/Hevini/g)?.length ?? 0).toBeLessThanOrEqual(2);
    expect(page).not.toMatch(/brand === "Hevini"/);
  });
});

describe("spec estimates", () => {
  it("a heavier swingweight reads as more stable and less manoeuvrable", () => {
    const base = specBasis(find("Wilson", "Pro Staff 97 v14"), null);
    const light = specEstimate({ ...base, swingweight: 310 });
    const heavy = specEstimate({ ...base, swingweight: 335 });
    expect(heavy.stability).toBeGreaterThan(light.stability);
    expect(heavy.manoeuvrability).toBeLessThan(light.manoeuvrability);
    for (const a of ATTRIBUTES) for (const v of [light[a], heavy[a]]) expect(v).toBeGreaterThanOrEqual(1), expect(v).toBeLessThanOrEqual(5);
  });

  it("a stiffer frame reads as less comfortable", () => {
    const base = specBasis(find("Wilson", "Pro Staff 97 v14"), null);
    expect(specEstimate({ ...base, ra: 72 }).comfort).toBeLessThan(specEstimate({ ...base, ra: 58 }).comfort);
  });
});

describe("compare API and page", () => {
  it("returns up to three frames in the order asked for, each with a profile", async () => {
    const app = await getApp();
    const all = (await request(app).get("/api/rackets/search")).body as Array<{ id: number; brand: string; model: string }>;
    const ids = all.slice(0, 4).map((r) => r.id).reverse();
    const res = await request(app).get(`/api/racket-profiles/compare?ids=${ids.join(",")},abc`);
    expect(res.status).toBe(200);
    expect(res.body.map((x: { racket: { id: number } }) => x.racket.id)).toEqual(ids.slice(0, 3));
    for (const x of res.body) expect(x.profile.scores).toHaveLength(ATTRIBUTES.length);
  });

  it("lists which frames have outside evidence, and 404s an unknown frame", async () => {
    const app = await getApp();
    const list = (await request(app).get("/api/racket-profiles")).body as Array<{ coverage: string }>;
    expect(list.length).toBe(RACKET_EVIDENCE.length);
    expect((await request(app).get("/api/racket-profiles/999999")).status).toBe(404);
  });

  it("serves /rackets/compare to search engines as its own page, not a 404", async () => {
    const api = await getApp({ demo: true });
    const site = express();
    site.use(api);
    site.use("*", seoHtml(async () => fs.readFileSync(path.resolve(__dirname, "../client/index.html"), "utf8")));
    const res = await request(site).get("/rackets/compare").set("User-Agent", "Googlebot/2.1");
    expect(res.status).toBe(200);
    expect(res.text).toContain('<link rel="canonical" href="https://10is.app/rackets/compare"');
    expect(res.text).toContain("Compare rackets");
  });
});

describe("catalog corrections", () => {
  it("merges the duplicate Pure Aero 2023 row into the kept one, moving its saved recommendations", async () => {
    await getApp();
    const { db } = await import("../server/db");
    const { rackets, recommendationRuns } = await import("../shared/schema");
    const { eq } = await import("drizzle-orm");
    const { seedCatalog } = await import("../server/seed");
    const { storage } = await import("../server/storage");
    // Recreate the old duplicate with a recommendation pointing at it, as production has it.
    const dup = await storage.createRacket({ brand: "Babolat", model: "Pure Aero 100 2023", headSize: 100, stringPattern: "16x19" });
    const [run] = await db.insert(recommendationRuns).values({ racketId: dup.id, inputsJson: {}, outputJson: {}, confidence: "high" } as typeof recommendationRuns.$inferInsert).returning();
    await seedCatalog();
    const kept = await storage.findRacket("Babolat", "Pure Aero 2023");
    expect(await storage.findRacket("Babolat", "Pure Aero 100 2023")).toBeUndefined();
    const [after] = await db.select().from(recommendationRuns).where(eq(recommendationRuns.id, run.id));
    expect(after.racketId).toBe(kept!.id);
    expect((await db.select().from(rackets).where(eq(rackets.id, dup.id))).length).toBe(0);
  });

  it("uses the maker's Solution 1 specs and Tennis Warehouse's measured stiffness", () => {
    const s1 = find("Hevini", "Solution 1");
    expect([s1.headSize, s1.weightUnstrung, s1.balance, s1.recTensionMin, s1.recTensionMax]).toEqual([97, 300, "6 pts HL", 50, 60]);
    for (const e of RACKET_EVIDENCE) {
      if (!e.measured?.flexRa) continue;
      expect(find(e.brand, e.model).stiffnessRa, `${e.brand} ${e.model}`).toBe(e.measured.flexRa);
    }
  });
});
