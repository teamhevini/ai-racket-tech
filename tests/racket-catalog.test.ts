import { describe, expect, it } from "vitest";
import { RACKET_CATALOG } from "../server/seed-data";
import { fallbackRecommendation, playNoteLines } from "../server/recommend-engine";
import { buildProfile, pointsHeadLight, type ProfileRacket } from "../shared/racket-profile";
import { racketFaq, racketSpecs, sourceTitle } from "../shared/racket-faq";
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
  Mizuno: ["can.mizuno.com", "usa.mizuno.com"],
};
// Prince publishes no spec page. Only these four may use a shop as the source, and only this shop: at least one
// other, separate shop gives the same head size, pattern and unstrung weight.
const SHOP_SOURCED: Record<string, string> = {
  "Prince Tour 98 2026": "www.extreme-tennis.eu",
  "Prince Tour 100 310g 2026": "www.extreme-tennis.eu",
  "Prince Tour 100 290g 2026": "www.extreme-tennis.eu",
  "Prince Tour 100P 2026": "www.extreme-tennis.eu",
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
      const shop = SHOP_SOURCED[`${r.brand} ${r.model}`];
      expect(shop ? [shop] : MAKER_HOSTS[r.brand], r.model).toContain(new URL(r.sourceUrl!).host);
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

  it("uses a shop as the source only for the four Prince Tours", () => {
    const shops = sourced.filter((r) => !MAKER_HOSTS[r.brand]?.includes(new URL(r.sourceUrl!).host));
    expect(shops.map((r) => `${r.brand} ${r.model}`).sort()).toEqual(Object.keys(SHOP_SOURCED).sort());
    for (const r of sourced) expect(sourceTitle(r.sourceUrl!), r.model).toBe(shops.includes(r) ? "Specs on a shop's page" : "Manufacturer details");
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

// Sources: docs/design/racket-catalog/stiffness.html. RA 68 and up gets the softer, lower-tension advice.
describe("older rackets with corrected stiffness", () => {
  it.each(["TF-X1 300", "TF-X1 285 2022", "TF-X1 275 2022", "Tempo 298 IGA 2023", "Tempo 298 Iga", "CX 400 2024", "T-Fight 315 Isoflex", "Pro Staff 97L v14", "Nova FS 100", "EZONE 100L 2022"])("%s counts as stiff", (model) => {
    expect(find(model).stiffnessRa).toBeGreaterThanOrEqual(68);
  });
  it.each(["Ultra 100L v4", "Extreme MP L 2024", "Blackout 300 v2 2025", "Pure Aero Plus 2023", "Pure Aero Team 2023", "Pure Aero Lite 2023", "Beast 100 2022"])("%s does not count as stiff", (model) => {
    expect(find(model).stiffnessRa).toBeLessThan(68);
  });
  it.each([
    ["C10 Pro 2022", { stringPattern: "16x19", weightUnstrung: 330, balance: "7 pts HL" }],
    ["CX 200 Tour 18x20 2024", { headSize: 95, weightUnstrung: 315 }],
    ["T-Fight 315 Isoflex", { stringPattern: "16x19" }],
    ["ATS Textreme Tour 100P", { stringPattern: "18x20" }],
    ["Textreme Tour 100P 2022", { stringPattern: "18x20" }],
    ["Beast 100 2022", { stringPattern: "16x19" }],
    ["ATS Textreme Tour 98", { stringPattern: "16x19" }],
    ["SX 300 LS 2024", { weightUnstrung: 285 }],
    ["FX 500 Tour 2022", { headSize: 98, weightUnstrung: 305 }],
    ["TF-X1 275 2022", { headSize: 105 }],
    ["Ki Q+ 5 2022", { weightUnstrung: 300, stringPattern: "16x20" }],
    ["Ki Q+ Tour Pro 2022", { stringPattern: "16x19", weightUnstrung: 315, balance: "7 pts HL" }],
  ])("%s matches its source", (model, specs) => {
    expect(find(model)).toMatchObject(specs);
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

describe("the 2026 rackets added in January 2027", () => {
  it.each([
    ["Muse 98 2026", 98, "16x18", 305, "6 pts HL", "yonex/muse"],
    ["Muse 107 2026", 107, "16x18", 280, "1 pt HH", "yonex/muse"],
    ["Squared 2026", 100, "16x18", 295, "12 pts HL", "head/squared"],
    ["Chroma 305 XTD 2026", 99, "16x20", 305, "6 pts HL", "solinco/chroma"],
    ["Chroma 290 2026", 99, "16x20", 290, null, "solinco/chroma"],
    ["Ki Q+ 5 Pro 2026", 100, "16x20", 310, "7 pts HL", "prokennex/ki-q-5-2026"],
    ["Ki Q+ Tour Pro 2026", 98, "18x20", 305, "4 pts HL", "prokennex/ki-q-tour-2026"],
    ["Acrostrike 305 2026", 98, "16x19", 305, "2 pts HL", "mizuno/acrostrike-305"],
    ["Tour 100P 2026", 100, "18x20", 305, "7 pts HL", "prince/tour-2026"],
  ])("%s has its own numbers and 3D look", (model, head, pattern, weight, balance, look) => {
    const r = find(model);
    expect([r.headSize, r.stringPattern, r.weightUnstrung, r.balance]).toEqual([head, pattern, weight, balance]);
    expect(resolveFrameProfile(r).id).toBe(look);
  });

  it("scores the very head-light Head Squared inside the scale, and quicker than a normal 295 g frame", () => {
    const scores = (model: string) => buildProfile(find(model), null, null).scores;
    const quickness = (model: string) => scores(model).find((a) => a.key === "manoeuvrability")!.score;
    for (const a of scores("Squared 2026")) {
      expect(a.score, a.key).toBeGreaterThanOrEqual(1);
      expect(a.score, a.key).toBeLessThanOrEqual(10);
    }
    expect(quickness("Squared 2026")).toBeGreaterThan(quickness("Boom MP 2026"));
  });
});
