/**
 * Racket play profiles: how a frame actually plays, for the compare tool (/rackets/compare).
 *
 * The evidence (shared/racket-evidence.ts) is public player discussion and reviews, gathered and summarised in
 * our own words: Tennis Warehouse playtests and measured specs, Tennisnerd, Reddit r/10s, Talk Tennis and
 * YouTube. This file turns that evidence into comparable scores with one formula for every frame:
 *
 *  1. Each source is rated 1–5 on each attribute it actually talks about (null when it says nothing).
 *     Tennis Warehouse's 0–100 team scores are converted to the same 1–5 scale.
 *  2. Specs give a second, rough estimate (measured specs first, the maker's listed specs otherwise).
 *  3. The score blends the two, leaning on the sources the more of them there are: with no source the score
 *     is the spec estimate and is shown as estimated.
 *  4. Confidence comes from how many sources rate the attribute and how much they agree.
 *
 * Every frame goes through exactly the same code, our own Hevini Solution 1 included. A maker's own description
 * (MAKER_NOTES) is shown, labelled as the maker's, but never feeds a score, the same way we ignore Wilson's or
 * Babolat's marketing. Nothing here may sort, boost or suggest a frame by brand.
 */

export const ATTRIBUTES = ["power", "control", "spin", "comfort", "feel", "manoeuvrability", "stability", "forgiveness"] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

export const ATTRIBUTE_LABEL: Record<Attribute, string> = {
  power: "Power",
  control: "Control",
  spin: "Spin",
  comfort: "Comfort",
  feel: "Feel and feedback",
  manoeuvrability: "Maneuverability",
  stability: "Stability",
  forgiveness: "Forgiveness",
};

/** What a low and a high score mean, in a player's words. */
export const ATTRIBUTE_ENDS: Record<Attribute, [string, string]> = {
  power: ["You supply the pace", "Free, easy pace"],
  control: ["Lively, harder to keep in", "Precise and predictable"],
  spin: ["Flatter ball", "Easy spin"],
  comfort: ["Firm, more shock", "Plush, arm-friendly"],
  feel: ["Muted, little feedback", "You feel every ball"],
  manoeuvrability: ["Heavy to swing", "Quick and whippy"],
  stability: ["Gets pushed around", "Rock solid"],
  forgiveness: ["Small sweetspot", "Forgiving off-center"],
};

// ─── Evidence (what the data file holds) ────────────────────────────────────

export type Rating = 1 | 2 | 3 | 4 | 5 | null;

export interface EvidenceSource {
  id: string;
  kind: "retailer-playtest" | "expert-review" | "forum" | "video";
  site: string;
  title: string;
  url: string;
  date: string | null;
  ratings: Partial<Record<Attribute, Rating>>;
  /** Our own words, never the source's. */
  summary: string;
}

export interface SourcedLine {
  text: string;
  sources: string[];
}

export interface Measured {
  strungWeightG: number | null;
  swingweight: number | null;
  balanceCm: number | null;
  balancePtsHL: number | null;
  flexRa: number | null;
  source: { name: string; url: string };
}

/** Tennis Warehouse playtest team averages, 0–100. */
export interface TwScores {
  power?: number | null;
  control?: number | null;
  maneuverability?: number | null;
  stability?: number | null;
  comfort?: number | null;
  feel?: number | null;
  topspin?: number | null;
  url: string;
  reviewDate?: string | null;
}

export interface RacketEvidence {
  brand: string;
  model: string;
  /** When the evidence was gathered (YYYY-MM). */
  gathered: string;
  measured: Measured | null;
  twScores: TwScores | null;
  sources: EvidenceSource[];
  plays: {
    contact: SourcedLine | null;
    feedback: SourcedLine | null;
    swing: SourcedLine | null;
    forgiveness: SourcedLine | null;
  };
  greatIf: SourcedLine[];
  skipIf: SourcedLine[];
  /** Honest caveats: thin data, version mismatches, disagreements. */
  notes?: string;
}

/** The maker's own description. Shown labelled, never scored. */
export interface MakerNote {
  brand: string;
  model: string;
  label: string;
  lines: string[];
}

// ─── Specs the formula needs ────────────────────────────────────────────────

export interface ProfileRacket {
  id: number;
  brand: string;
  model: string;
  headSize: number | null;
  stringPattern: string | null;
  weightUnstrung: number | null;
  balance: string | null;
  stiffnessRa: number | null;
  beamWidth: string | null;
  recTensionMin?: number | null;
  recTensionMax?: number | null;
}

export const keyOf = (r: { brand: string; model: string }) => `${r.brand}|${r.model}`.toLowerCase();

const clamp = (v: number, lo = 1, hi = 5) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;

/** "7 pts HL" → 7, "2 pts HH" → -2, "320mm" → null. */
export function pointsHeadLight(balance: string | null | undefined): number | null {
  const m = /(-?\d+(?:\.\d+)?)\s*pts?\s*(HL|HH|head\s*light|head\s*heavy)?/i.exec(balance ?? "");
  if (!m) return null;
  const n = Number(m[1]);
  return /HH|heavy/i.test(m[2] ?? "") ? -n : n;
}

/** "23/26/23mm" → 26 (the widest point drives power and forgiveness). */
export function maxBeam(beam: string | null | undefined): number | null {
  const nums = (beam ?? "").match(/\d+(?:\.\d+)?/g)?.map(Number).filter((n) => n > 15 && n < 35);
  return nums?.length ? Math.max(...nums) : null;
}

function pattern(p: string | null | undefined): { mains: number; crosses: number } | null {
  const m = /(\d+)\s*x\s*(\d+)/i.exec(p ?? "");
  return m ? { mains: Number(m[1]), crosses: Number(m[2]) } : null;
}

export interface SpecBasis {
  swingweight: number;
  swingweightMeasured: boolean;
  strungWeight: number;
  strungWeightMeasured: boolean;
  ra: number;
  raMeasured: boolean;
  /** False when nobody publishes a stiffness: `ra` is then a neutral 65 for the formula only, never shown. */
  raKnown: boolean;
  head: number;
  beam: number;
  pattern: { mains: number; crosses: number } | null;
}

/**
 * The numbers the formula uses. Measured values (Tennis Warehouse's strung measurements) win; otherwise the
 * maker's listed specs, with strung swingweight and weight estimated from them.
 */
export function specBasis(r: ProfileRacket, m: Measured | null): SpecBasis {
  const w = r.weightUnstrung ?? 300;
  const hl = pointsHeadLight(r.balance) ?? 4;
  // Rough strung swingweight from listed weight and balance; good to about ±8.
  const estSw = 322 + 0.8 * (w - 300) - 2.5 * (hl - 4);
  return {
    swingweight: m?.swingweight ?? estSw,
    swingweightMeasured: m?.swingweight != null,
    strungWeight: m?.strungWeightG ?? w + 16,
    strungWeightMeasured: m?.strungWeightG != null,
    ra: m?.flexRa ?? r.stiffnessRa ?? 65,
    raMeasured: m?.flexRa != null,
    raKnown: (m?.flexRa ?? r.stiffnessRa) != null,
    head: r.headSize ?? 100,
    beam: maxBeam(r.beamWidth) ?? 23,
    pattern: pattern(r.stringPattern),
  };
}

/** Rough 1–5 estimates from specs alone. Deliberately simple and the same for every frame. */
export function specEstimate(b: SpecBasis): Record<Attribute, number> {
  const p = b.pattern;
  const density = p ? p.mains * p.crosses : 304; // 16x19 = 304
  const denser = (density - 304) / 56; // 18x20 → 1, 16x18 → -0.29
  const power = clamp(3 + (b.ra - 64) / 6 + (b.head - 99) / 3 + (b.swingweight - 322) / 14 + (b.beam - 23) / 4);
  return {
    power,
    control: clamp(3 - (power - 3) * 0.6 + denser * 0.8 + (99 - b.head) / 4),
    spin: clamp(3 - denser * 0.9 + (b.head - 99) / 4 + (b.beam >= 25 ? 0.2 : 0)),
    comfort: clamp(3 - (b.ra - 64) / 3.5 + (b.strungWeight - 318) / 30),
    feel: clamp(3 - (b.ra - 64) / 6 - (b.beam - 23) / 3),
    manoeuvrability: clamp(3 - (b.swingweight - 322) / 9 - (b.strungWeight - 318) / 30),
    stability: clamp(3 + (b.swingweight - 322) / 9 + (b.strungWeight - 318) / 20),
    forgiveness: clamp(3 + (b.head - 99) / 2 + (b.swingweight - 322) / 25 + (b.beam - 23) / 5),
  };
}

/**
 * Tennis Warehouse's team scores (0–100) on our 1–5 scale. Their scores cluster in the high 70s to low 90s;
 * 83 is about the middle of current frames, and every 3 points is one step.
 */
export function twToFive(score: number | null | undefined): Rating {
  if (score == null) return null;
  return Math.round(clamp(3 + (score - 83) / 3)) as Rating;
}

const TW_FIELD: Partial<Record<Attribute, keyof TwScores>> = {
  power: "power",
  control: "control",
  spin: "topspin",
  comfort: "comfort",
  feel: "feel",
  manoeuvrability: "maneuverability",
  stability: "stability",
};

/** One source's 1–5 rating for an attribute. The Tennis Warehouse playtest uses its measured team scores. */
export function sourceRating(s: EvidenceSource, a: Attribute, tw: TwScores | null): number | null {
  if (s.kind === "retailer-playtest" && tw && s.url && sameUrl(s.url, tw.url)) {
    const f = TW_FIELD[a];
    const v = f ? twToFive(tw[f] as number | null | undefined) : null;
    if (v != null) return v;
  }
  const r = s.ratings[a];
  return r == null ? null : r;
}

const sameUrl = (a: string, b: string) => a.split(/[?#]/)[0].replace(/\/$/, "") === b.split(/[?#]/)[0].replace(/\/$/, "");

// ─── The profile ────────────────────────────────────────────────────────────

export type Confidence = "high" | "medium" | "mixed" | "low" | "estimate";

export interface AttributeScore {
  key: Attribute;
  label: string;
  /** 1–10, one decimal. */
  score: number;
  confidence: Confidence;
  /** Sources that rated this attribute. */
  sources: number;
  /** Source ratings only, 1–5, for transparency. */
  ratings: number[];
}

export type Coverage = "full" | "partial" | "limited";

export interface PlayLine {
  text: string;
  /** Source ids; empty when estimated from specs. */
  sources: string[];
  estimated: boolean;
}

export interface RacketProfile {
  racketId: number;
  brand: string;
  model: string;
  coverage: Coverage;
  /** Sources with at least one rating: people who actually played it and said how. */
  playSources: number;
  scores: AttributeScore[];
  specs: {
    swingweight: { value: number; measured: boolean };
    strungWeight: { value: number; measured: boolean };
    /** `known: false` means no published stiffness; show it as unknown, not as the number. */
    ra: { value: number; measured: boolean; known: boolean };
    balanceCm: number | null;
    measuredBy: { name: string; url: string } | null;
  };
  plays: { contact: PlayLine; feedback: PlayLine; swing: PlayLine; forgiveness: PlayLine };
  greatIf: PlayLine[];
  skipIf: PlayLine[];
  sources: Array<Pick<EvidenceSource, "id" | "kind" | "site" | "title" | "url" | "date" | "summary">>;
  maker: MakerNote | null;
  notes: string | null;
  gathered: string | null;
  similar: Array<{ racketId: number; brand: string; model: string }>;
}

/** 1–5 → 1–10. */
const toTen = (v: number) => round1(1 + (v - 1) * 2.25);

function sd(xs: number[]): number {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

export function confidenceFor(ratings: number[]): Confidence {
  if (ratings.length === 0) return "estimate";
  if (ratings.length === 1) return "low";
  // Two steps or more apart on a five-point scale: the sources don't agree, and we say so.
  if (Math.max(...ratings) - Math.min(...ratings) >= 2 && sd(ratings) > 0.8) return "mixed";
  if (ratings.length >= 3 && sd(ratings) <= 0.8) return "high";
  return "medium";
}

export function scoreAttributes(r: ProfileRacket, ev: RacketEvidence | null): AttributeScore[] {
  const est = specEstimate(specBasis(r, ev?.measured ?? null));
  return ATTRIBUTES.map((a) => {
    const ratings = (ev?.sources ?? []).map((s) => sourceRating(s, a, ev?.twScores ?? null)).filter((x): x is number => x != null);
    const n = ratings.length;
    const mean = n ? ratings.reduce((s, x) => s + x, 0) / n : 0;
    // One source counts as much as the specs; three sources outweigh them three to one.
    const w = n / (n + 1);
    const blended = n ? w * mean + (1 - w) * est[a] : est[a];
    return { key: a, label: ATTRIBUTE_LABEL[a], score: toTen(blended), confidence: confidenceFor(ratings), sources: n, ratings };
  });
}

export function coverageFor(playSources: number): Coverage {
  return playSources >= 4 ? "full" : playSources >= 2 ? "partial" : "limited";
}

/** Plain lines from specs, for frames without enough player reports. Always marked as estimated. */
export function estimatedPlays(b: SpecBasis): RacketProfile["plays"] {
  const stiff = b.ra >= 67 ? "stiff" : b.ra >= 62 ? "medium-firm" : "flexible";
  const ra = `RA ${b.ra}${b.raMeasured ? " (measured)" : ""}`;
  const sw = `${Math.round(b.swingweight)}${b.swingweightMeasured ? "" : " (estimated)"}`;
  const line = (text: string): PlayLine => ({ text, sources: [], estimated: true });
  return {
    contact: line(
      !b.raKnown
        ? "We found no published stiffness for this frame, so we can't say how firm it feels at contact."
        : stiff === "stiff"
          ? `At ${ra} it's a stiff frame, so expect a firm, direct response at contact.`
          : stiff === "flexible"
            ? `At ${ra} it's on the flexible side, so expect the ball to sit on the strings a little longer.`
            : `At ${ra} it sits in the middle: neither boardy nor soft.`,
    ),
    feedback: line(
      !b.raKnown
        ? "Without a stiffness figure we can't tell how much shock reaches your arm. If your arm gets sore, pick a softer string."
        : stiff === "stiff"
          ? "Stiff frames usually pass more shock to the hand; a dampener and softer strings help."
          : "Frames this flexible usually pass less shock to the arm.",
    ),
    swing: line(
      b.swingweight >= 330
        ? `A swingweight around ${sw} is on the heavy side: plenty of plow-through, slower to whip.`
        : b.swingweight <= 315
          ? `A swingweight around ${sw} is light: quick to swing, less mass behind the ball.`
          : `A swingweight around ${sw} is middle of the road: easy to swing, reasonable plow-through.`,
    ),
    forgiveness: line(
      b.head >= 100
        ? `A ${b.head} sq in head gives a fairly generous sweetspot.`
        : b.head <= 97
          ? `A ${b.head} sq in head is compact: rewards clean contact, punishes mishits more.`
          : `A ${b.head} sq in head is a middle-size target.`,
    ),
  };
}

export function estimatedFit(b: SpecBasis): { greatIf: PlayLine[]; skipIf: PlayLine[] } {
  const e = (text: string): PlayLine => ({ text, sources: [], estimated: true });
  const greatIf: PlayLine[] = [];
  const skipIf: PlayLine[] = [];
  if (b.head <= 98) greatIf.push(e("You swing fast and hit the middle of the strings often."));
  if (b.head >= 100) greatIf.push(e("You want a bigger target on off-center hits."));
  if (b.swingweight <= 318) greatIf.push(e("You want a racket that's quick to swing and maneuver."));
  if (b.swingweight >= 328) greatIf.push(e("You like mass behind the ball against hard hitters."));
  if (b.raKnown && b.ra >= 67) skipIf.push(e("You have, or have had, elbow or shoulder trouble."));
  if (b.head <= 97) skipIf.push(e("You're still developing consistent contact."));
  if (b.swingweight >= 330) skipIf.push(e("You tire late in long matches or swing slowly."));
  if (b.raKnown && b.ra <= 60) skipIf.push(e("You want a crisp, direct response off the frame."));
  return { greatIf: greatIf.slice(0, 3), skipIf: skipIf.slice(0, 3) };
}

const fromSourced = (l: SourcedLine | null | undefined): PlayLine | null => (l && l.sources.length ? { text: l.text, sources: l.sources, estimated: false } : null);

export function buildProfile(r: ProfileRacket, ev: RacketEvidence | null, maker: MakerNote | null): RacketProfile {
  const b = specBasis(r, ev?.measured ?? null);
  const scores = scoreAttributes(r, ev);
  const playSources = (ev?.sources ?? []).filter((s) => ATTRIBUTES.some((a) => sourceRating(s, a, ev?.twScores ?? null) != null)).length;
  const est = estimatedPlays(b);
  const fit = estimatedFit(b);
  const sourcedGreat = (ev?.greatIf ?? []).map(fromSourced).filter((x): x is PlayLine => !!x);
  const sourcedSkip = (ev?.skipIf ?? []).map(fromSourced).filter((x): x is PlayLine => !!x);
  return {
    racketId: r.id,
    brand: r.brand,
    model: r.model,
    coverage: coverageFor(playSources),
    playSources,
    scores,
    specs: {
      swingweight: { value: Math.round(b.swingweight), measured: b.swingweightMeasured },
      strungWeight: { value: Math.round(b.strungWeight), measured: b.strungWeightMeasured },
      ra: { value: b.ra, measured: b.raMeasured, known: b.raKnown },
      balanceCm: ev?.measured?.balanceCm ?? null,
      measuredBy: ev?.measured ? ev.measured.source : null,
    },
    plays: {
      contact: fromSourced(ev?.plays.contact) ?? est.contact,
      feedback: fromSourced(ev?.plays.feedback) ?? est.feedback,
      swing: fromSourced(ev?.plays.swing) ?? est.swing,
      forgiveness: fromSourced(ev?.plays.forgiveness) ?? est.forgiveness,
    },
    greatIf: sourcedGreat.length ? sourcedGreat : fit.greatIf,
    skipIf: sourcedSkip.length ? sourcedSkip : fit.skipIf,
    sources: (ev?.sources ?? []).map(({ id, kind, site, title, url, date, summary }) => ({ id, kind, site, title, url, date, summary })),
    maker,
    notes: ev?.notes ?? null,
    gathered: ev?.gathered ?? null,
    similar: [],
  };
}

/**
 * Similar frames by how they play (scores) and what they are (head, swingweight, stiffness). Only frames with
 * at least partial outside data can be suggested, so a frame is never recommended on estimates alone; the rule
 * is the same for every brand.
 */
export function attachSimilar(profiles: RacketProfile[], racketsById: Map<number, ProfileRacket>, count = 3): RacketProfile[] {
  const vec = (p: RacketProfile) => {
    const r = racketsById.get(p.racketId);
    return [
      ...p.scores.map((s) => s.score / 10),
      ((r?.headSize ?? 100) - 98) / 3,
      (p.specs.swingweight.value - 322) / 10,
      (p.specs.ra.value - 64) / 5,
    ];
  };
  const vecs = new Map(profiles.map((p) => [p.racketId, vec(p)]));
  const dist = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));
  const candidates = profiles.filter((p) => p.coverage !== "limited");
  return profiles.map((p) => ({
    ...p,
    similar: candidates
      .filter((c) => c.racketId !== p.racketId)
      .map((c) => ({ c, d: dist(vecs.get(p.racketId)!, vecs.get(c.racketId)!) }))
      .sort((x, y) => x.d - y.d || x.c.racketId - y.c.racketId)
      .slice(0, count)
      .map(({ c }) => ({ racketId: c.racketId, brand: c.brand, model: c.model })),
  }));
}

// ─── "Which suits me?" ──────────────────────────────────────────────────────

export interface FitResult {
  racketId: number;
  /** Mean of the chosen attributes, 1–10. */
  fit: number;
  /** How many of the chosen attributes rest on specs only. */
  estimated: number;
}

/**
 * Ranks the compared frames on what the player picked. Ties keep the player's own order; brand never matters.
 * The caller says "too close to call" when the top two are within CLOSE_CALL.
 */
export const CLOSE_CALL = 0.5;

export function fitFor(profiles: RacketProfile[], wants: Attribute[]): FitResult[] {
  if (!wants.length) return [];
  return profiles
    .map((p, i) => {
      const picked = p.scores.filter((s) => wants.includes(s.key));
      return {
        racketId: p.racketId,
        fit: round1(picked.reduce((s, x) => s + x.score, 0) / picked.length),
        estimated: picked.filter((s) => s.confidence === "estimate").length,
        i,
      };
    })
    .sort((a, b) => b.fit - a.fit || a.i - b.i)
    .map(({ i: _i, ...rest }) => rest);
}
