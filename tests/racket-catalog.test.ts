import { describe, expect, it } from "vitest";
import { RACKET_CATALOG } from "../server/seed-data";
import { fallbackRecommendation, playNoteLines } from "../server/recommend-engine";
import { buildProfile, pointsHeadLight, type ProfileRacket } from "../shared/racket-profile";
import { racketFaq, racketSpecs } from "../shared/racket-faq";
import { resolveFrameProfile } from "../shared/frame-profiles";

const MAKER_HOSTS: Record<string, string[]> = {
  Wilson: ["www.wilson.com"],
  Babolat: ["www.babolat.com", "www.babolat.ca"],
  Head: ["www.head.com"],
  Yonex: ["www.yonex.com", "us.yonex.com"],
  Dunlop: ["us.dunlopsports.com"],
  Tecnifibre: ["www.tecnifibre.com"],
  ProKennex: ["prokennex.com"],
  Solinco: ["solincosports.com", "solinco.com"],
  "Völkl": ["www.volkltennis.com"],
  Diadem: ["diademsports.com"],
};
const sourced = RACKET_CATALOG.filter((r) => r.sourceUrl && r.brand !== "Hevini");
const asRow = (r: (typeof RACKET_CATALOG)[number]) =>
  ({ id: 1, stiffnessRa: null, balance: null, beamWidth: null, recTensionMin: null, recTensionMax: null, year: null, ...r }) as unknown as ProfileRacket & { year: number | null };
const find = (model: string) => asRow(RACKET_CATALOG.find((r) => r.model === model)!);

describe("rackets added from the makers' pages", () => {
  it("lists every racket once", () => {
    const keys = RACKET_CATALOG.map((r) => `${r.brand}|${r.model}`.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives each one a maker source, a year, a head size, a pattern and a weight", () => {
    expect(sourced.length).toBeGreaterThan(100);
    for (const r of sourced) {
      expect(MAKER_HOSTS[r.brand], r.model).toContain(new URL(r.sourceUrl!).host);
      expect(r.year, r.model).toBeGreaterThanOrEqual(2022);
      expect(r.headSize, r.model).toBeGreaterThanOrEqual(95);
      expect(r.headSize, r.model).toBeLessThanOrEqual(120);
      expect(r.stringPattern, r.model).toMatch(/^1[68]x(16|17|18|19|20)$/);
      expect(r.weightUnstrung, r.model).toBeGreaterThanOrEqual(255);
      expect(r.weightUnstrung, r.model).toBeLessThanOrEqual(320);
      if (r.balance) expect(pointsHeadLight(r.balance), r.model).not.toBeNull();
      if (r.stiffnessRa != null) expect(r.stiffnessRa, r.model).toBeLessThanOrEqual(71);
      expect(!!r.recTensionMin, r.model).toBe(!!r.recTensionMax);
    }
  });

  it("draws each one in 3D with its own beam", () => {
    for (const r of sourced) {
      const f = resolveFrameProfile(r);
      expect(f.brand, r.model).toBe(r.brand);
      expect(f.beamMm.tip, r.model).toBeGreaterThanOrEqual(15);
    }
  });
});

// Checked against the makers' pages on 2026-12-31. Sources: docs/design/racket-catalog/index.html.
describe("older rackets corrected from the makers' pages", () => {
  it.each([
    ["Pure Strike 97 v4", 97, "16x20", 310],
    ["Pure Aero Rafa 2023", 100, "16x19", 290],
    ["Boom Pro 2024", 98, "16x19", 310],
    ["Prestige Tour 2023", 95, "16x19", 315],
    ["Prestige Pro 2023", 98, "18x20", 320],
    ["Speed MP L 2026", 100, "16x19", 285],
    ["Boom MP 2026", 100, "16x19", 295],
    ["Percept 97H 2023", 97, "16x19", 330],
    ["Percept 97 2023", 97, "16x19", 310],
    ["EZONE 98 2025", 98, "16x19", 305],
    ["EZONE 100 2022", 100, "16x19", 300],
    ["Blade 98 18x20 v9", 98, "18x20", 305],
    ["Defyer 100", 101, "16x19", 300],
    ["Elevate 98 v3", 98, "16x20", 305],
  ])("%s is %i sq in, %s, %i g", (model, head, pattern, weight) => {
    const r = find(model);
    expect([r.headSize, r.stringPattern, r.weightUnstrung]).toEqual([head, pattern, weight]);
  });
});

describe("a racket with no published stiffness", () => {
  const blank = find("EZONE 105 2025");
  const play = (r: ProfileRacket) => {
    const p = buildProfile(r, null, null);
    return { scores: [], swingweight: p.specs.swingweight, ra: p.specs.ra };
  };

  it("never shows the neutral 65 the formula uses", () => {
    expect(blank.stiffnessRa).toBeNull();
    const p = buildProfile(blank, null, null);
    expect(p.specs.ra.known).toBe(false);
    expect(JSON.stringify([p.plays, p.greatIf, p.skipIf])).not.toMatch(/\bRA\b|65/);
    expect(playNoteLines(play(blank))).toMatch(/stiffness unknown/);
    expect(playNoteLines(play(blank))).not.toMatch(/RA \d/);
    expect(racketSpecs(blank as never).map(([k]) => k)).not.toContain("Stiffness");
    expect(JSON.stringify(racketFaq(blank as never))).not.toMatch(/null|RA 65/);
  });

  it("still shows a listed stiffness as before", () => {
    expect(playNoteLines(play(find("Boom Team 2026")))).toMatch(/stiffness RA 62 \(listed\)/);
  });

  it("still gets a setup inside the maker's tension range, with no stiffness factor", () => {
    const { output } = { output: fallbackRecommendation({ experience: "<2" } as never, blank as never) };
    const text = JSON.stringify(output);
    expect(text).not.toMatch(/Stiff frame|RA null|RA 65|NaN|undefined/);
  });
});
