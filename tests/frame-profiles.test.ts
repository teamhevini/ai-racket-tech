import { describe, expect, it } from "vitest";
import { RACKET_CATALOG } from "../server/seed-data";
import { FRAME_FAMILIES, parseBeam, resolveFrameProfile } from "../shared/frame-profiles";

/**
 * The 3D racket draws each catalog frame from a profile. Every racket must resolve to
 * one, the big families must get their own colourway, and anything unknown must fall
 * back to a neutral frame rather than the Hevini.
 */

const fam = (brand: string, model: string) => resolveFrameProfile({ brand, model }).id;
const HEX = /^#[0-9a-f]{6}$/i;

describe("frame profiles", () => {
  it("resolves every catalog racket to a valid profile", () => {
    expect(RACKET_CATALOG.length).toBeGreaterThanOrEqual(145);
    for (const r of RACKET_CATALOG) {
      const p = resolveFrameProfile(r);
      const where = `${r.brand} ${r.model}`;
      expect(p.id, where).not.toBe("generic/default");
      expect([27, 27.5], where).toContain(p.lengthIn);
      expect(p.aspect, where).toBeGreaterThan(0.65);
      expect(p.aspect, where).toBeLessThan(0.85);
      for (const v of Object.values(p.beamMm)) expect(v, where).toBeGreaterThanOrEqual(18);
      const L = p.livery;
      for (const c of [L.base, L.bumper, L.grip, L.cap, L.text, L.edge, L.inner, L.front, L.back, L.shift, L.camo, ...(L.bands ?? []).map((b) => b[2])]) {
        if (c !== undefined) expect(c, where).toMatch(HEX);
      }
      // Only the Hevini keeps its own artwork.
      expect(!!p.hevini, where).toBe(r.brand === "Hevini");
    }
  });

  it("gives most catalog rackets their own family, not just the brand default", () => {
    const own = RACKET_CATALOG.filter((r) => !resolveFrameProfile(r).id.endsWith("/default")).length;
    expect(own / RACKET_CATALOG.length).toBeGreaterThan(0.9);
  });

  it("maps the big families to the right colourway", () => {
    expect(fam("Babolat", "Pure Aero 2023")).toBe("babolat/pure-aero");
    expect(fam("Babolat", "Pure Aero 98 2026")).toBe("babolat/pure-aero-2026");
    expect(fam("Babolat", "Pure Aero Rafa 2023")).toBe("babolat/pure-aero-rafa");
    expect(fam("Babolat", "Pure Drive 2021")).toBe("babolat/pure-drive");
    expect(fam("Babolat", "Pure Drive Gen 11 2025")).toBe("babolat/pure-drive-2025");
    expect(fam("Babolat", "Pure Strike VS 2022")).toBe("babolat/pure-strike-vs");
    expect(fam("Wilson", "Blade 98 16x19 v9")).toBe("wilson/blade-v9");
    expect(fam("Wilson", "Blade 98 v8 18x20")).toBe("wilson/blade-v8");
    expect(fam("Wilson", "Clash 100L v2")).toBe("wilson/clash-v2");
    expect(fam("Wilson", "Pro Staff 85 v14")).toBe("wilson/pro-staff-v14");
    expect(fam("Head", "Speed Pro Legend 2024")).toBe("head/speed-legend");
    expect(fam("Head", "Speed MP 2026")).toBe("head/speed-2026");
    expect(fam("Head", "Radical MP 2023")).toBe("head/radical");
    expect(fam("Head", "Gravity Pro 2025")).toBe("head/gravity-2025");
    expect(fam("Yonex", "EZONE 98 2025")).toBe("yonex/ezone-2025");
    expect(fam("Yonex", "VCORE Pro 97D")).toBe("yonex/vcore-pro");
    expect(fam("Yonex", "VCORE 98 8th Gen")).toBe("yonex/vcore-8");
    expect(fam("Yonex", "VCORE 100L 2023")).toBe("yonex/vcore");
    expect(fam("Tecnifibre", "T-Fight 300 Isoflex")).toBe("tecnifibre/t-fight");
    expect(fam("Solinco", "Blackout 300 v2 2025")).toBe("solinco/blackout-v2");
    expect(fam("Völkl", "V-Cell 10 300")).toBe("volkl/v-cell-10");
    expect(fam("Volkl", "C10 Pro 2022")).toBe("volkl/c10");
    expect(fam("ProKennex", "Ki Q+ Tour Pro 2022")).toBe("prokennex/ki-q-tour");
  });

  it("uses true colours for the signature families", () => {
    const base = (b: string, m: string) => resolveFrameProfile({ brand: b, model: m }).livery.base.toLowerCase();
    expect(base("Babolat", "Pure Aero 2023")).toBe("#f5e000"); // yellow
    expect(base("Babolat", "Pure Drive 2021")).toBe("#0072ce"); // blue
    expect(base("Wilson", "Clash 100 v2")).toBe("#c8102e"); // red
    expect(base("Wilson", "Pro Staff 97 v14")).toBe("#151515"); // black
    expect(base("Head", "Radical MP 2023")).toBe("#f26b21"); // orange
    expect(base("Yonex", "VCORE 98 2023")).toBe("#c8102e"); // red
  });

  it("gives a new version its own paint, and leaves the old version alone", () => {
    for (const [brand, now, before] of [
      ["Wilson", "Blade 98 16x19 v10", "Blade 98 16x19 v9"],
      ["Wilson", "Clash 100 v3", "Clash 100 v2"],
      ["Wilson", "Ultra 100 v5", "Ultra 100 v4"],
      ["Wilson", "Burn 100S v6", "Burn 100 v5"],
      ["Head", "Radical MP 2025", "Radical MP 2023"],
      ["Tecnifibre", "TF40 305 16x19 v3", "TF40 305 16x19"],
      ["Tecnifibre", "Tempo Tour 2026", "Tempo 298 Iga"],
    ]) {
      expect(fam(brand, now)).not.toBe(fam(brand, before));
      expect(resolveFrameProfile({ brand, model: now }).guess).toBeFalsy();
    }
    expect(fam("Wilson", "Blade Feel 103 2026")).toBe("wilson/blade-feel");
    expect(fam("ProKennex", "Ki Q+ 5 2022")).toBe("prokennex/ki-q-5");
  });

  it("draws Yonex heads isometric, and Plus models half an inch longer", () => {
    for (const r of RACKET_CATALOG.filter((x) => x.brand === "Yonex")) expect(resolveFrameProfile(r).head).toBe("isometric");
    expect(resolveFrameProfile({ brand: "Babolat", model: "Pure Drive Plus 2021" }).lengthIn).toBe(27.5);
    expect(resolveFrameProfile({ brand: "Babolat", model: "Pure Aero Plus 2023" }).lengthIn).toBe(27.5);
    expect(resolveFrameProfile({ brand: "ProKennex", model: "Ki Q+ 5 2022" }).lengthIn).toBe(27);
    expect(resolveFrameProfile({ brand: "Babolat", model: "Pure Drive 2021" }).lengthIn).toBe(27);
  });

  it("does not leak a brand's house stripes into a family's colourway", () => {
    // Head's house livery has a white edge; the Radical's colourway has none.
    expect(resolveFrameProfile({ brand: "Head", model: "Radical MP 2023" }).livery.edge).toBeUndefined();
  });

  it("falls back to the brand default, then a neutral frame", () => {
    const warrior = resolveFrameProfile({ brand: "Prince", model: "Warrior 100 310" });
    expect(warrior.id).toBe("prince/default");
    expect(warrior.guess).toBe(true);
    expect(fam("Wilson", "Hyper Hammer 5.3")).toBe("wilson/default");
    const unknown = resolveFrameProfile({ brand: "Acme", model: "Rocket 100" });
    expect(unknown.id).toBe("generic/default");
    expect(unknown.label).toBeNull();
    expect(resolveFrameProfile(null).id).toBe("generic/default");
    expect(resolveFrameProfile({}).hevini).toBeFalsy();
  });

  it("finds the brand in a typed-in racket name", () => {
    expect(fam("", "Wilson Blade 98 v9")).toBe("wilson/blade-v9");
    expect(fam("", "my babolat pure aero")).toBe("babolat/pure-aero");
    expect(fam("", "Hevini Solution 1")).toBe("hevini/solution-1");
  });

  it("keeps the Hevini exactly as the landing page draws it", () => {
    const h = resolveFrameProfile({ brand: "Hevini", model: "Solution 1", beamWidth: "21mm" });
    expect(h.hevini).toBe(true);
    expect(h.aspect).toBeCloseTo(13.15 / 17.35, 6);
    expect(h.beamMm).toEqual({ tip: 21.5, shoulder: 21.5, throat: 21.5 });
    expect(h.lengthIn).toBe(27);
  });

  it("parses beam widths", () => {
    expect(parseBeam("21mm")).toEqual({ tip: 21, shoulder: 21, throat: 21 });
    expect(parseBeam("23/26/23mm")).toEqual({ tip: 23, shoulder: 26, throat: 23 });
    expect(parseBeam("23-26mm")).toEqual({ tip: 23, shoulder: 26, throat: 23 });
    expect(parseBeam("23.75/25/23mm")).toEqual({ tip: 23.75, shoulder: 25, throat: 23 });
    expect(parseBeam(null)).toEqual({ tip: 22, shoulder: 22, throat: 22 });
  });

  it("has unique family keys", () => {
    const keys = FRAME_FAMILIES.flatMap((b) => b.families);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
