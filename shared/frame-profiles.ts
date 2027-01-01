/**
 * Frame profiles: what a catalog racket looks like, for the 3D holo racket.
 *
 * One renderer draws every frame from a profile: head shape, length, beam taper and a
 * colourway. Profiles are matched by brand + model family, with a per-brand default and
 * a neutral fallback, so every racket in the catalog (and any racket typed in by hand)
 * resolves to something sensible.
 *
 * Colours and proportions only. No logos, wordmarks or artwork are reproduced; the only
 * text drawn on a non-Hevini frame is the brand name in a plain sans-serif.
 *
 * Colourways come from manufacturer and retailer listings (Tennis Warehouse, Babolat,
 * Head, Wilson, Yonex, Solinco, Diadem pages), checked 2026-12. Hex values are estimates
 * from photos and colour names. Families marked `guess: true` had no reliable listing
 * and use the brand's house colours instead.
 *
 * Checked by eye against the maker's own product page, 2026-12-31: Blade v10, Blade Feel, Clash v3,
 * Ultra v5, Burn v6, RF 01, Energy XL, Fire, TF40 v3, Tempo Tour 2026, LX, LX Team, Ki Q+ 2026 (Q+ 5 and Tour on 2027-01-01).
 * Colour names from a shop or review only, so where each colour sits is our guess: Radical 2025,
 * Boost Drive, Evo Drive, Astrel, V1 Classic, Axis, Muse, Squared, Chroma, Acrostrike, Prince Tour 2026.
 */

export type HeadShape = "oval" | "teardrop" | "isometric" | "round";
export type Finish = "matte" | "gloss" | "metallic" | "pearl" | "shift";

export interface FrameLivery {
  /** Main paint colour. */
  base: string;
  /** Colour bands by height: [from, to, colour], 0 = butt, 1 = tip. Later bands win. */
  bands?: Array<[number, number, string]>;
  /** Width of the fade between bands, as a fraction of length (0 = hard edge). */
  fade?: number;
  /** Outer side faces (where a frame usually carries its graphics), from `edgeFrom` up. */
  edge?: string;
  edgeFrom?: number;
  /** Inner face (towards the strings). */
  inner?: string;
  /** Front / back face overrides, for "flip" frames that differ face to face. */
  front?: string;
  back?: string;
  /** Hand-applied camo blotches (Solinco Blackout v2). */
  camo?: string;
  finish: Finish;
  /** Second colour seen at grazing angles, for colour-shift paint. */
  shift?: string;
  bumper: string;
  grip: string;
  cap: string;
  /** Ink for the small brand-name label. */
  text: string;
}

export interface FrameProfile {
  /** Family key, e.g. "babolat/pure-aero-2023". Brand defaults end in "/default". */
  id: string;
  /** Human name of the family, e.g. "Babolat Pure Aero (2023)". */
  family: string;
  brand: string;
  /** Plain brand-name label drawn on the frame's sides; null for none. */
  label: string | null;
  head: HeadShape;
  /** Width / length of the head, centreline. The Hevini PS97 is 0.758. */
  aspect: number;
  /** Bridge: "arched" follows the head curve, "flat" squares it off. */
  bridge: "arched" | "flat";
  lengthIn: 27 | 27.5;
  /** Beam depth in mm at the tip, the shoulders (3 and 9 o'clock to the throat) and the throat arms. */
  beamMm: { tip: number; shoulder: number; throat: number };
  livery: FrameLivery;
  /** The Hevini Solution 1 keeps its own tech-pack artwork. */
  hevini?: boolean;
  /** No reliable colourway found; brand house colours used. */
  guess?: boolean;
}

// ─── Colour helpers ─────────────────────────────────────────────────────────

const BLACK = "#141414";
const WHITE = "#f4f4f2";

type Family = {
  id: string;
  family: string;
  match: RegExp;
  head?: HeadShape;
  aspect?: number;
  bridge?: "arched" | "flat";
  livery: Partial<FrameLivery> & Pick<FrameLivery, "base">;
  guess?: boolean;
};

type Brand = {
  key: string;
  name: string;
  /** Matches the brand as stored in the catalog or typed by a player. */
  match: RegExp;
  head: HeadShape;
  aspect: number;
  bridge: "arched" | "flat";
  /** House colours, used for families without their own entry. */
  livery: Partial<FrameLivery> & Pick<FrameLivery, "base">;
  families: Family[];
};

/** Lower half black: the throat, bridge and lower hoop of most modern frames. */
const lowerBlack = (to = 0.5, c = BLACK): [number, number, string] => [0, to, c];

const BRANDS: Brand[] = [
  {
    key: "wilson",
    name: "Wilson",
    match: /^wilson\b/i,
    head: "oval",
    aspect: 0.76,
    bridge: "arched",
    livery: { base: BLACK, edge: "#c8102e" },
    families: [
      { id: "defyer", family: "Defyer", match: /\bdefyer\b/i, livery: { base: "#d7261e", bands: [lowerBlack(0.46)], edge: BLACK, edgeFrom: 0.62, finish: "gloss" } },
      { id: "rf-01", family: "RF 01", match: /\brf ?01\b/i, livery: { base: "#1a1b1d", finish: "metallic", grip: "#a4623c", text: "#b9bdc2" } },
      { id: "energy-xl", family: "Energy XL", match: /\benergy xl\b/i, livery: { base: BLACK, bands: [[0.4, 0.66, "#f0cf12"]], fade: 0.06, finish: "gloss" } },
      { id: "blade-v10", family: "Blade (v10)", match: /\bblade\b.*\bv10\b/i, livery: { base: "#12865f", finish: "gloss", grip: "#143f35" } },
      { id: "blade-feel", family: "Blade Feel", match: /\bblade feel\b/i, livery: { base: "#79a82c", bands: [[0.86, 1.01, "#2c3a1a"]], fade: 0.05, camo: "#4a6b1f", finish: "metallic" } },
      { id: "blade-v8", family: "Blade (v8)", match: /\bblade\b.*\bv8\b/i, livery: { base: "#2f5a3e", bands: [lowerBlack(0.42)], finish: "shift", shift: "#b0703f", inner: BLACK } },
      { id: "blade-v9", family: "Blade (v9)", match: /\bblade\b/i, livery: { base: "#1f4a3a", bands: [lowerBlack(0.42)], inner: BLACK, edge: "#24584a", finish: "matte" } },
      { id: "clash-v3", family: "Clash (v3)", match: /\bclash\b.*\bv3\b/i, aspect: 0.78, livery: { base: "#1b1b1c", bands: [[0.27, 0.47, "#d2182b"], [0.86, 0.94, "#d2182b"]], fade: 0.02, finish: "matte" } },
      { id: "clash-v2", family: "Clash (v2)", match: /\bclash\b/i, aspect: 0.78, livery: { base: "#c8102e", bands: [lowerBlack(0.5)], edge: "#1a1a1a", edgeFrom: 0.55, finish: "gloss" } },
      { id: "pro-staff-v14", family: "Pro Staff (v14)", match: /\bpro ?staff\b/i, aspect: 0.74, livery: { base: "#151515", edge: "#7a2e2a", edgeFrom: 0.5, finish: "shift", shift: "#8a6438" } },
      { id: "ultra-v5", family: "Ultra (v5)", match: /\bultra\b.*\bv5\b/i, aspect: 0.78, livery: { base: "#1d3fdc", inner: "#2b8fe8", finish: "gloss" } },
      { id: "ultra-v4", family: "Ultra (v4)", match: /\bultra\b/i, aspect: 0.78, livery: { base: "#1e5bc6", bands: [lowerBlack(0.48)], finish: "metallic" } },
      { id: "shift", family: "Shift", match: /\bshift\b/i, livery: { base: "#f2f4f7", edge: "#cfe3f2", inner: "#dfe8ee", finish: "pearl", grip: "#f0f0ee", bumper: "#d8d8d8", text: "#8a96a3" } },
      { id: "burn-v6", family: "Burn (v6)", match: /\bburn\b.*\bv6\b/i, aspect: 0.78, livery: { base: "#e8801f", bands: [[0.84, 1.01, BLACK]], fade: 0.03, finish: "metallic" } },
      { id: "burn", family: "Burn", match: /\bburn\b/i, aspect: 0.78, livery: { base: "#f26a1b", bands: [lowerBlack(0.5)], finish: "gloss" } },
    ],
  },
  {
    key: "babolat",
    name: "Babolat",
    match: /^babolat\b/i,
    head: "teardrop",
    aspect: 0.77,
    bridge: "flat",
    livery: { base: "#0072ce", inner: BLACK, finish: "gloss" },
    families: [
      { id: "pure-aero-rafa", family: "Pure Aero Rafa", match: /\bpure aero\b.*\brafa\b/i, livery: { base: "#f5e000", bands: [lowerBlack(0.6), [0.3, 0.46, "#6a2c91"]], fade: 0.03, finish: "gloss" } },
      { id: "pure-aero-2026", family: "Pure Aero (2026)", match: /\bpure aero\b.*\b2026\b/i, livery: { base: "#6e7378", bands: [lowerBlack(0.44), [0.86, 1.01, "#e5f21a"]], fade: 0.04, edge: "#e5f21a", edgeFrom: 0.5, finish: "metallic" } },
      { id: "pure-aero", family: "Pure Aero (2023)", match: /\bpure aero\b/i, livery: { base: "#f5e000", bands: [lowerBlack(0.6)], fade: 0.035, inner: BLACK, finish: "gloss" } },
      { id: "pure-drive-2025", family: "Pure Drive (Gen 11, 2025)", match: /\bpure drive\b.*\b(gen ?11|2025)\b/i, livery: { base: "#2f6fb5", bands: [lowerBlack(0.52, "#0e1f3d")], fade: 0.05, inner: "#0e1f3d", finish: "metallic" } },
      { id: "pure-drive", family: "Pure Drive (2021)", match: /\bpure drive\b/i, livery: { base: "#0072ce", bands: [lowerBlack(0.4)], inner: BLACK, finish: "gloss" } },
      { id: "boost-drive", family: "Boost Drive", match: /\bboost drive\b/i, livery: { base: "#1f5fbf", bands: [[0.2, 0.46, WHITE]], edge: "#f07d1a", edgeFrom: 0.7, finish: "gloss" } },
      { id: "evo-drive", family: "Evo Drive", match: /\bevo drive\b/i, livery: { base: "#1f6fd0", bands: [[0.2, 0.48, WHITE]], finish: "gloss" } },
      { id: "pure-strike-vs", family: "Pure Strike VS", match: /\bpure strike\b.*\bvs\b/i, livery: { base: "#b8bcc2", bands: [lowerBlack(0.46)], edge: "#d2232a", edgeFrom: 0.55, finish: "metallic" } },
      { id: "pure-strike", family: "Pure Strike (Gen 4)", match: /\bpure strike\b/i, head: "oval", aspect: 0.76, livery: { base: WHITE, bands: [lowerBlack(0.48)], edge: "#d2232a", edgeFrom: 0.52, finish: "gloss", text: BLACK } },
    ],
  },
  {
    key: "head",
    name: "Head",
    match: /^head\b/i,
    head: "oval",
    aspect: 0.77,
    bridge: "arched",
    livery: { base: BLACK, edge: WHITE },
    families: [
      { id: "squared", family: "Squared", match: /\bsquared\b/i, livery: { base: "#5d6166", finish: "shift", shift: "#b0489a" } },
      { id: "speed-legend", family: "Speed Legend", match: /\bspeed\b.*\blegend\b/i, livery: { base: "#111111", edge: "#2a2a2a", finish: "gloss" } },
      { id: "speed-2026", family: "Speed (2026)", match: /\bspeed\b.*\b2026\b/i, livery: { base: "#f3f1ec", bands: [lowerBlack(0.55, "#1c2230")], fade: 0.06, finish: "pearl", text: "#1c2230" } },
      { id: "speed", family: "Speed (2024)", match: /\bspeed\b/i, livery: { base: "#f2f2f2", bands: [lowerBlack(0.56, "#111111")], edge: "#111111", edgeFrom: 0.8, finish: "gloss", text: "#111111" } },
      { id: "radical-2025", family: "Radical (2025)", match: /\bradical\b.*\b2025\b/i, livery: { base: "#ff5a1c", bands: [lowerBlack(0.48)], finish: "gloss" } },
      { id: "radical", family: "Radical (2023)", match: /\bradical\b/i, livery: { base: "#f26b21", bands: [lowerBlack(0.5, "#1b2a4a")], inner: "#1b2a4a", finish: "gloss" } },
      { id: "gravity-2025", family: "Gravity (2025)", match: /\bgravity\b.*\b2025\b/i, aspect: 0.8, livery: { base: "#111111", front: "#2a4da8", finish: "shift", shift: "#5b7ad8" } },
      { id: "gravity", family: "Gravity (2023)", match: /\bgravity\b/i, aspect: 0.8, livery: { base: "#111111", front: "#5b2a86", edge: "#2a1640", finish: "gloss" } },
      { id: "extreme-2026", family: "Extreme (2026)", match: /\bextreme\b.*\b2026\b/i, livery: { base: "#f0e600", bands: [lowerBlack(0.55)], fade: 0.08, finish: "metallic" } },
      { id: "extreme-2024", family: "Extreme (2024)", match: /\bextreme\b.*\b2024\b/i, livery: { base: "#e6f000", bands: [lowerBlack(0.5)], edge: "#d9cfb4", edgeFrom: 0.78, finish: "gloss" } },
      { id: "extreme", family: "Extreme (2022)", match: /\bextreme\b/i, livery: { base: "#e8e000", bands: [lowerBlack(0.5)], edge: "#8a9a5b", edgeFrom: 0.55, finish: "gloss" } },
      { id: "boom-2026", family: "Boom (2026)", match: /\bboom\b.*\b2026\b/i, livery: { base: "#ff6f61", bands: [lowerBlack(0.5)], finish: "gloss" } },
      { id: "boom", family: "Boom (2024)", match: /\bboom\b/i, livery: { base: "#151515", edge: "#ff6f61", edgeFrom: 0.42, bands: [[0.88, 1.01, "#ff6f61"]], finish: "gloss" } },
      { id: "prestige", family: "Prestige (2023)", match: /\bprestige\b/i, head: "teardrop", aspect: 0.73, livery: { base: "#6e0f1a", bands: [lowerBlack(0.48)], fade: 0.04, finish: "gloss" } },
    ],
  },
  {
    key: "yonex",
    name: "Yonex",
    match: /^yonex\b/i,
    head: "isometric",
    aspect: 0.79,
    bridge: "arched",
    livery: { base: "#1b3e9c", bands: [lowerBlack(0.46)] },
    families: [
      { id: "ezone-2025", family: "EZONE (2025)", match: /\bezone\b.*\b2025\b/i, livery: { base: "#0a7cff", bands: [lowerBlack(0.46)], inner: BLACK, finish: "gloss" } },
      { id: "ezone", family: "EZONE (2022)", match: /\bezone\b/i, livery: { base: "#1b3e9c", bands: [lowerBlack(0.46)], edge: "#2f78c8", edgeFrom: 0.6, finish: "gloss" } },
      { id: "vcore-pro", family: "VCORE Pro", match: /\bvcore pro\b/i, livery: { base: "#2e4d3a", bands: [lowerBlack(0.46)], finish: "matte" } },
      { id: "vcore-8", family: "VCORE (8th gen)", match: /\bvcore\b.*\b(8th|2026)\b/i, livery: { base: "#9b111e", bands: [lowerBlack(0.46)], finish: "metallic" } },
      { id: "vcore", family: "VCORE (2023)", match: /\bvcore\b/i, livery: { base: "#c8102e", bands: [lowerBlack(0.46)], finish: "gloss" } },
      { id: "muse", family: "Muse", match: /\bmuse\b/i, livery: { base: "#cdd0d3", finish: "pearl", text: "#5b6670" } },
      { id: "astrel", family: "Astrel", match: /\bastrel\b/i, livery: { base: "#dfe3e6", finish: "gloss", text: "#5b6670" } },
      { id: "percept", family: "Percept (2023)", match: /\bpercept\b/i, livery: { base: "#4b5320", bands: [lowerBlack(0.46)], finish: "matte" } },
    ],
  },
  {
    key: "dunlop",
    name: "Dunlop",
    match: /^dunlop\b/i,
    head: "oval",
    aspect: 0.77,
    bridge: "arched",
    livery: { base: "#d0202e", bands: [lowerBlack(0.5)] },
    families: [
      { id: "cx", family: "CX", match: /\bcx\b/i, livery: { base: "#d0202e", bands: [lowerBlack(0.5)], finish: "gloss" } },
      { id: "fx", family: "FX", match: /\bfx\b/i, livery: { base: "#1f5fbf", bands: [lowerBlack(0.5)], finish: "gloss" } },
      { id: "lx-team", family: "LX Team", match: /\blx team\b/i, livery: { base: "#8db4c6", bands: [[0.82, 1.01, "#8a6248"]], fade: 0.03, finish: "metallic", grip: "#e4e2dc" } },
      { id: "lx", family: "LX", match: /\blx\b/i, livery: { base: "#a9afad", bands: [[0.82, 1.01, "#b07a55"]], fade: 0.03, finish: "metallic", grip: "#e4e2dc" } },
      { id: "sx", family: "SX", match: /\bsx\b/i, livery: { base: "#f2e600", bands: [lowerBlack(0.5)], finish: "gloss" } },
    ],
  },
  {
    key: "tecnifibre",
    name: "Tecnifibre",
    match: /^tecnifibre\b/i,
    head: "oval",
    aspect: 0.76,
    bridge: "arched",
    livery: { base: WHITE, bands: [lowerBlack(0.48)], edge: "#1f3a93", edgeFrom: 0.55, text: BLACK },
    families: [
      { id: "tf40-v3", family: "TF40 (v3)", match: /\btf40\b.*\bv3\b/i, livery: { base: WHITE, bands: [[0.88, 1.01, "#4c4a35"], [0.85, 0.88, "#ff6a2b"]], finish: "gloss", grip: "#f0f0ee", text: BLACK } },
      { id: "tf40", family: "TF40", match: /\btf40\b/i, livery: { base: WHITE, bands: [lowerBlack(0.48, "#1f3a93")], edge: "#d2232a", edgeFrom: 0.6, finish: "gloss", text: "#1f3a93" } },
      { id: "t-fight", family: "T-Fight", match: /\bt-?fight\b/i, livery: { base: WHITE, bands: [lowerBlack(0.48)], edge: "#d2232a", edgeFrom: 0.62, inner: "#1f3a93", finish: "gloss", text: BLACK } },
      { id: "tf-x1", family: "TF-X1", match: /\btf-?x1\b/i, livery: { base: WHITE, bands: [lowerBlack(0.48)], edge: "#1f5fbf", edgeFrom: 0.55, finish: "gloss", text: BLACK } },
      { id: "fire", family: "Fire", match: /\bfire\b/i, livery: { base: WHITE, bands: [[0.68, 1.01, "#e6f51a"]], fade: 0.05, finish: "gloss", grip: "#ecece8", text: BLACK } },
      { id: "tempo-tour-2026", family: "Tempo Tour (2026)", match: /\btempo tour\b.*\b2026\b/i, livery: { base: WHITE, bands: [[0.74, 1.01, "#1fb5ac"], [0.36, 0.4, "#1fb5ac"]], fade: 0.02, finish: "gloss", grip: "#f0f0ee", text: BLACK } },
      { id: "tempo", family: "Tempo (Iga)", match: /\btempo\b/i, livery: { base: WHITE, bands: [[0.3, 0.48, "#2bb3a8"]], edge: "#2bb3a8", edgeFrom: 0.55, finish: "gloss", grip: "#f0f0ee", text: "#1d7f77" } },
    ],
  },
  {
    key: "prince",
    name: "Prince",
    match: /^prince\b/i,
    head: "oval",
    aspect: 0.78,
    bridge: "arched",
    livery: { base: BLACK, edge: "#f07d1a", edgeFrom: 0.5 },
    families: [
      { id: "tour-2026", family: "Tour (2026)", match: /^\s*tour\b.*\b2026\b/i, livery: { base: BLACK, edge: "#f07d1a", edgeFrom: 0.5, finish: "gloss" } },
      { id: "phantom", family: "Phantom", match: /\bphantom\b/i, head: "round", aspect: 0.8, livery: { base: "#1f7a4a", bands: [lowerBlack(0.48)], finish: "gloss" } },
      { id: "ats-textreme", family: "ATS Textreme Tour", match: /\bats\b.*\btextreme\b/i, livery: { base: WHITE, bands: [lowerBlack(0.48)], edge: "#f07d1a", edgeFrom: 0.58, finish: "gloss", text: BLACK } },
      { id: "textreme-tour", family: "Textreme Tour (2022)", match: /\btextreme\b/i, guess: true, livery: { base: BLACK, edge: "#f07d1a", edgeFrom: 0.5, finish: "gloss" } },
      { id: "ripstick", family: "Ripstick", match: /\bripstick\b/i, livery: { base: "#c8202a", bands: [lowerBlack(0.5)], finish: "gloss" } },
      { id: "beast", family: "Beast", match: /\bbeast\b/i, guess: true, livery: { base: BLACK, edge: "#c8202a", edgeFrom: 0.5, finish: "gloss" } },
    ],
  },
  {
    key: "solinco",
    name: "Solinco",
    match: /^solinco\b/i,
    head: "oval",
    aspect: 0.77,
    bridge: "arched",
    livery: { base: "#121212", finish: "matte" },
    families: [
      { id: "chroma", family: "Chroma", match: /\bchroma\b/i, livery: { base: "#4b2a78", finish: "metallic" } },
      { id: "blackout-v2", family: "Blackout (v2)", match: /\bblackout\b.*\bv2\b/i, livery: { base: "#121212", camo: "#3a3a3a", finish: "matte" } },
      { id: "blackout", family: "Blackout", match: /\bblackout\b/i, livery: { base: "#121212", edge: "#1e1e1e", finish: "matte", text: "#4a4a4a" } },
      { id: "whiteout", family: "Whiteout", match: /\bwhiteout\b/i, livery: { base: WHITE, bands: [lowerBlack(0.44)], finish: "gloss", grip: "#f0f0ee", text: BLACK } },
    ],
  },
  {
    key: "volkl",
    name: "Völkl",
    match: /^v[oö]lkl\b/i,
    head: "oval",
    aspect: 0.77,
    bridge: "arched",
    livery: { base: BLACK, edge: "#f2d500", edgeFrom: 0.5 },
    families: [
      { id: "c10", family: "C10 Pro", match: /\bc10\b/i, livery: { base: BLACK, edge: "#f2d500", edgeFrom: 0.5, finish: "gloss" } },
      { id: "v1-classic", family: "V1 Classic", match: /\bv1 classic\b/i, livery: { base: WHITE, bands: [lowerBlack(0.48)], finish: "gloss", text: BLACK } },
      { id: "v-cell-8", family: "V-Cell 8", match: /\bv-?cell 8\b/i, livery: { base: "#c8202a", bands: [lowerBlack(0.5)], finish: "gloss" } },
      { id: "v-cell-10", family: "V-Cell 10", match: /\bv-?cell 10\b/i, livery: { base: "#f2d500", bands: [lowerBlack(0.5)], finish: "gloss" } },
    ],
  },
  {
    key: "prokennex",
    name: "ProKennex",
    match: /^pro ?kennex\b/i,
    head: "oval",
    aspect: 0.77,
    bridge: "arched",
    livery: { base: BLACK, edge: "#2e8b3a", edgeFrom: 0.5 },
    families: [
      { id: "ki-q-15-2026", family: "Ki Q+ 15 (2026)", match: /\bki q\+ ?15\b.*\b2026\b/i, livery: { base: "#767c83", edge: "#19b5a0", edgeFrom: 0.55, inner: "#19b5a0", finish: "metallic", grip: "#f0f0ee" } },
      { id: "ki-q-20-2026", family: "Ki Q+ 20 (2026)", match: /\bki q\+ ?20\b.*\b2026\b/i, livery: { base: "#767c83", edge: "#4cc23a", edgeFrom: 0.55, inner: "#4cc23a", finish: "metallic", grip: "#f0f0ee" } },
      { id: "ki-q-30-2026", family: "Ki Q+ 30 (2026)", match: /\bki q\+ ?30\b.*\b2026\b/i, livery: { base: "#767c83", edge: "#f0561d", edgeFrom: 0.55, inner: "#f0561d", finish: "metallic", grip: "#f0f0ee" } },
      { id: "ki-q-5-2026", family: "Ki Q+ 5 (2026)", match: /\bki q\+ ?5\b.*\b2026\b/i, livery: { base: "#4d5257", bands: [lowerBlack(0.3)], fade: 0.06, inner: "#b6e01f", finish: "metallic", grip: "#f0f0ee" } },
      { id: "ki-q-tour-2026", family: "Ki Q+ Tour (2026)", match: /\bki q\+ ?tour\b.*\b2026\b/i, livery: { base: "#767c83", inner: "#c3d3de", finish: "metallic" } },
      { id: "ki-q-tour", family: "Ki Q+ Tour", match: /\bki q\+? ?tour\b/i, livery: { base: BLACK, edge: "#2e8b3a", edgeFrom: 0.5, finish: "gloss" } },
      { id: "black-ace", family: "Black Ace", match: /\bblack ace\b/i, livery: { base: BLACK, edge: "#c8202a", edgeFrom: 0.5, finish: "gloss" } },
      { id: "ki-q-5", family: "Ki Q+ 5", match: /\bki q\+? ?5\b/i, livery: { base: BLACK, edge: "#e8e8e8", edgeFrom: 0.5, finish: "gloss" } },
      { id: "ki-15", family: "Ki 15", match: /\bki 15\b/i, livery: { base: "#2a5db0", edge: "#e8e8e8", edgeFrom: 0.5, bands: [lowerBlack(0.42)], finish: "gloss" } },
    ],
  },
  {
    key: "diadem",
    name: "Diadem",
    match: /^diadem\b/i,
    head: "oval",
    aspect: 0.77,
    bridge: "arched",
    livery: { base: BLACK, edge: "#1b9aaa", edgeFrom: 0.5 },
    families: [
      { id: "elevate", family: "Elevate", match: /\belevate\b/i, livery: { base: "#2b5c9e", bands: [lowerBlack(0.48)], finish: "metallic" } },
      { id: "axis", family: "Axis", match: /\baxis\b/i, livery: { base: "#1b9aaa", bands: [lowerBlack(0.48)], edge: "#e6e01a", edgeFrom: 0.7, finish: "gloss" } },
    ],
  },
  {
    key: "mizuno",
    name: "Mizuno",
    match: /^mizuno\b/i,
    head: "oval",
    aspect: 0.76,
    bridge: "arched",
    livery: { base: "#b3152a", finish: "gloss" },
    families: [
      { id: "acrostrike-305", family: "Acrostrike 305", match: /\bacrostrike\b/i, livery: { base: "#b3152a", finish: "gloss" } },
    ],
  },
  { key: "slazenger", name: "Slazenger", match: /^slazenger\b/i, head: "oval", aspect: 0.77, bridge: "arched", livery: { base: "#1c2a4a", edge: "#e8e8e8", edgeFrom: 0.5 }, families: [] },
  { key: "gamma", name: "Gamma", match: /^gamma\b/i, head: "oval", aspect: 0.77, bridge: "arched", livery: { base: BLACK, edge: "#c8202a", edgeFrom: 0.5 }, families: [] },
  { key: "pacific", name: "Pacific", match: /^pacific\b/i, head: "oval", aspect: 0.77, bridge: "arched", livery: { base: BLACK, edge: "#9aa0a6", edgeFrom: 0.5 }, families: [] },
];

const LIVERY_DEFAULTS: Omit<FrameLivery, "base"> = {
  finish: "gloss",
  bumper: "#1b1b1b",
  grip: "#1c1c1c",
  cap: "#141414",
  text: "#f2f2f2",
};

/** Text ink that reads on the base paint, unless the family sets one. */
function inkFor(base: string) {
  const n = parseInt(base.slice(1), 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum > 150 ? "#141414" : "#f2f2f2";
}

/** Beam depth in mm from the catalog's "21mm", "23/26/23mm" or "23-26mm". */
export function parseBeam(beamWidth?: string | null): FrameProfile["beamMm"] {
  const nums = String(beamWidth ?? "")
    .match(/\d+(\.\d+)?/g)
    ?.map(Number)
    .filter((n) => n >= 15 && n <= 35);
  if (!nums?.length) return { tip: 22, shoulder: 22, throat: 22 };
  if (nums.length === 1) return { tip: nums[0], shoulder: nums[0], throat: nums[0] };
  if (nums.length === 2) return { tip: nums[0], shoulder: nums[1], throat: nums[0] };
  return { tip: nums[0], shoulder: nums[1], throat: nums[2] };
}

/** Plus / XL / 27.5 frames are half an inch longer. */
const isLong = (model: string) => /\b(plus|xl|xtd|27\.5)\b|\b100\+/i.test(model);

const HEVINI: FrameProfile = {
  id: "hevini/solution-1",
  family: "Hevini Solution 1",
  brand: "Hevini",
  label: null,
  head: "oval",
  aspect: 13.15 / 17.35,
  bridge: "arched",
  lengthIn: 27,
  beamMm: { tip: 21.5, shoulder: 21.5, throat: 21.5 },
  livery: { ...LIVERY_DEFAULTS, base: "#f3f3f0", finish: "matte", text: "#111111" },
  hevini: true,
};

/** Neutral graphite frame for a racket we can't place. */
const GENERIC_LIVERY: FrameLivery = { ...LIVERY_DEFAULTS, base: "#2b2e33", edge: "#8d949c", edgeFrom: 0.5, finish: "metallic" };

export interface RacketLike {
  brand?: string | null;
  model?: string | null;
  beamWidth?: string | null;
}

/** Find the brand in the brand field, or at the start of a free-text label ("Wilson Blade 98"). */
function findBrand(brand: string, model: string): { b: Brand | null; model: string } {
  const b = BRANDS.find((x) => x.match.test(brand.trim()));
  if (b) return { b, model };
  const text = `${brand} ${model}`.trim();
  for (const x of BRANDS) {
    const m = text.match(new RegExp(x.match.source.replace("^", "(?:^|\\s)"), "i"));
    if (m) return { b: x, model: text.slice((m.index ?? 0) + m[0].length) };
  }
  return { b: null, model: text };
}

/**
 * The frame profile for a racket. Never throws: Hevini's own frame keeps its tech-pack
 * look, known families get their colourway, other rackets of a known brand get the brand
 * default, and anything else a neutral graphite frame.
 */
export function resolveFrameProfile(r: RacketLike | null | undefined): FrameProfile {
  const brandIn = String(r?.brand ?? "");
  const modelIn = String(r?.model ?? "");
  const beamMm = parseBeam(r?.beamWidth);
  const lengthIn: 27 | 27.5 = isLong(modelIn) ? 27.5 : 27;

  if (/^hevini\b/i.test(brandIn.trim()) || /^hevini\b/i.test(modelIn.trim())) {
    return HEVINI;
  }

  const { b, model } = findBrand(brandIn, modelIn);
  if (!b) {
    return {
      id: "generic/default",
      family: "Generic frame",
      brand: brandIn.trim() || "",
      label: null,
      head: "oval",
      aspect: 0.77,
      bridge: "arched",
      lengthIn,
      beamMm,
      livery: GENERIC_LIVERY,
      guess: true,
    };
  }

  const fam = b.families.find((f) => f.match.test(model));
  // A family's colourway replaces the brand's house colours outright (no leaking edge stripes).
  const liv = fam ? fam.livery : b.livery;
  // The label sits on the outer face, so its ink contrasts with the edge colour when there is one.
  const livery: FrameLivery = { ...LIVERY_DEFAULTS, text: inkFor(liv.edge ?? liv.base), ...liv };
  // Babolat 98s have red grommets over the crown.
  if (fam?.id === "pure-drive-2025" && /\b98\b/.test(model)) livery.bumper = "#b3121c";

  return {
    id: `${b.key}/${fam?.id ?? "default"}`,
    family: `${b.name} ${fam?.family ?? "frame"}`,
    brand: b.name,
    label: b.name.toUpperCase(),
    head: fam?.head ?? b.head,
    aspect: fam?.aspect ?? b.aspect,
    bridge: fam?.bridge ?? b.bridge,
    lengthIn,
    beamMm,
    livery,
    guess: fam ? fam.guess : true,
  };
}

/** For tests and docs: every brand and family key the resolver knows. */
export const FRAME_FAMILIES = BRANDS.map((b) => ({ brand: b.name, key: b.key, families: b.families.map((f) => `${b.key}/${f.id}`) }));
