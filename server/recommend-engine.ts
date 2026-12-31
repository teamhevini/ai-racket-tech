import OpenAI from "openai";
import {
  recommendationOutputSchema,
  type JobFeel,
  type OnboardingInputs,
  type Racket,
  type RecommendationOutput,
} from "@shared/schema";

let _openai: OpenAI | null = null;
export function getOpenAI(): OpenAI {
  if (!_openai) {
    _openai = new OpenAI({
      apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY,
      baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL || undefined,
    });
  }
  return _openai;
}

export const aiConfigured = () => !!(process.env.AI_INTEGRATIONS_OPENAI_API_KEY ?? process.env.OPENAI_API_KEY);
export const AI_MODEL = process.env.OPENAI_MODEL ?? "gpt-4o";

export function confidenceFor(input: OnboardingInputs): "high" | "medium" | "estimated" {
  if (!input.racketId) return "estimated";
  if (!input.level || !input.stringHistory) return "medium";
  return "high";
}

/**
 * How the frame plays, from the racket compare profiles: scores 1–10 against popular frames and any measured
 * specs. Same for every frame; the engine never sees a brand preference.
 */
export interface PlayNotes {
  scores: Array<{ label: string; score: number; estimated: boolean }>;
  swingweight: { value: number; measured: boolean };
  ra: { value: number; measured: boolean; known: boolean };
}

export function playNoteLines(play: PlayNotes | null | undefined): string {
  if (!play) return "  Not available";
  const scores = play.scores.map((s) => `${s.label} ${s.score}${s.estimated ? " (estimated from specs)" : ""}`).join(", ");
  return `  ${scores}. Strung swingweight ${play.swingweight.value}${play.swingweight.measured ? " (measured)" : " (estimated)"}; stiffness ${play.ra.known ? `RA ${play.ra.value}${play.ra.measured ? " (measured)" : " (listed)"}` : "unknown (not published, so don't state one)"}.`;
}

/** The last restring on the player's own racket, with how they said it played. */
export interface LastSetup {
  mains: string | null;
  crosses: string | null;
  tensionMains: number | null;
  tensionCrosses: number | null;
  feel: JobFeel | null;
}

const FEEL_TEXT: Record<JobFeel, string> = {
  too_firm: "too firm / harsh",
  just_right: "just right",
  too_soft: "too soft / not enough control",
};

function lastSetupLines(last: LastSetup | null | undefined): string {
  if (!last || (!last.mains && last.tensionMains == null)) return "  None recorded.";
  const strings = [last.mains, last.crosses && last.crosses !== last.mains ? last.crosses : null].filter(Boolean).join(" / ") || "Unknown string";
  const tension = last.tensionMains != null ? `${last.tensionMains}${last.tensionCrosses != null && last.tensionCrosses !== last.tensionMains ? `/${last.tensionCrosses}` : ""} lbs` : "unknown tension";
  return `  - ${strings} at ${tension}. Player said it played: ${last.feel ? FEEL_TEXT[last.feel] : "no check-in yet"}.`;
}

export function buildPrompt(input: OnboardingInputs, racketSpecs: Racket | null | undefined, last?: LastSetup | null, play?: PlayNotes | null): string {
const ra = racketSpecs?.stiffnessRa;
const pattern = racketSpecs?.stringPattern;
const headSize = racketSpecs?.headSize;
const beam = racketSpecs?.beamWidth;
const bal = racketSpecs?.balance;
const wt = racketSpecs?.weightUnstrung;
const tMin = racketSpecs?.recTensionMin || 45;
const tMax = racketSpecs?.recTensionMax || 60;
const tMid = Math.round((tMin + tMax) / 2);

const prompt = `
  Act as a professional tennis racket technician. Recommend a string setup that
  fits BOTH the racket's physical specs AND the player's profile.

  Player Profile:
  - Level: ${input.level || "Unknown"}
  - Playstyle: ${input.playstyle || "Unknown"}
  - Goals: ${input.goals?.join(", ") || "None"}
  - Swing Speed: ${input.swingSpeed || "Unknown"}
  - Injury Risk: ${input.injuryRisk || "None"}
  - Play Frequency: ${input.frequency || "Unknown"} hours/week
  - String History: ${input.stringHistory || "Unknown"}
  - Tension History: ${input.tensionHistory || "Unknown"}
  - Years Playing: ${input.experience || "Unknown"}
  - Spin: ${input.spin || "Unknown"}
  - Preferred Feel: ${input.feel && input.feel !== "unsure" ? input.feel : "No preference"}
  - Preferred String Type: ${input.preferredType && input.preferredType !== "unsure" ? input.preferredType : "No preference"}

  Last Setup On This Racket (from the player's history):
${lastSetupLines(last)}

  Racket Specs:
  ${racketSpecs ? JSON.stringify(racketSpecs) : "Unknown Racket"}

  How This Racket Plays (scored 1–10 against popular frames, from independent player
  reviews where they exist, otherwise estimated from specs as marked; a measured RA
  overrides the listed one):
${playNoteLines(play)}
  Treat low Comfort like high stiffness (softer strings, lower tension) and low Feel
  as a reason to favor strings with more touch. Never contradict the SAFETY rules.

  Rules: apply ALL that fit, weighted by how strongly the spec and the player's
  profile push in the same direction.

  SAFETY / INJURY (highest priority)
  - Injury risk = elbow/shoulder/wrist OR racket stiffness RA >= 67: AVOID full
    stiff polyester. Recommend multifilament, natural gut, or a soft hybrid
    (gut/multi mains, soft poly crosses) and bias tension to the LOWER half of
    the racket's range (${tMin}–${tMid} lbs).

  FRAME STIFFNESS (RA = ${ra ?? "unknown"})
  - RA >= 68 (stiff frame, e.g. Pure Drive/Aero, Ultra): pair with a softer
    string or drop tension 2–3 lbs to protect the arm.
  - RA <= 62 (flexible frame, e.g. Pro Staff, Prestige, Blade): can handle
    stiffer/crisper strings; tension can sit mid-to-upper range for control.

  STRING PATTERN (${pattern ?? "unknown"})
  - 18x20 / 18x19 (dense, e.g. Prestige Pro, Pure Strike VS): poly is fine,
    tension can sit MID-LOW for a livelier response; great with control polys.
  - 16x19 / 16x20 (open-to-medium): standard tuning around mid-range.
  - 16x18 / 16x15 / very open (e.g. Prince ATS Tour 100P): use a
    spin-friendly poly and bias tension UPPER half (${tMid}–${tMax} lbs) to
    tame launch angle; warn about faster string movement / shorter life.

  HEAD SIZE & WEIGHT (${headSize ?? "?"} sq in, ${wt ?? "?"} g)
  - Head size >= 104 OR unstrung weight <= 285 g (tweener/light): LOWER tension
    (${tMin}–${tMid - 1}) for control; avoid stiffest polys.
  - Head size <= 98 AND weight >= 310 g (player's frame): the player needs to
    generate spin/power; mid tension and modern poly or hybrid work well.

  BEAM WIDTH (${beam ?? "unknown"})
  - Beam >= 25 mm (power frame): drop tension and/or soften strings to balance
    the extra power.
  - Beam <= 21 mm (control frame): can push tension slightly higher for feel.

  BALANCE (${bal ?? "unknown"})
  - Head-heavy (HH) or even-balance light frames generate easy power → soften
    string / drop tension.
  - 5+ pts head-light, traditional player frames → standard or upper-range
    tension is fine for control.

  PLAYSTYLE & GOALS
  - Heavy-spin baseliner / aggressive: shaped or textured poly mains; consider
    gut/multi crosses for comfort if RA is high.
  - All-court / serve & volley: hybrid with multi or gut for touch.
  - Defensive / comfort goals: multi or gut, lower tension.
  - Frequency 5+ hrs/week: warn about poly tension-loss; recommend
    restringing every ~15–20 hours or switching to multi/hybrid for durability.

  EXPERIENCE, SPIN & FEEL
  - Under 5 years playing: do NOT recommend full polyester unless the player
    already uses poly (string history) or asked for it; prefer multifilament,
    synthetic gut, or a soft hybrid.
  - Flat hitters: round, crisp strings, or a multi/hybrid; shaped poly adds little.
  - Heavy or extreme spin: shaped or textured poly mains, unless the arm rules
    apply (then a hybrid with soft crosses).
  - Feel "crisp": firm, responsive co-poly (e.g. Luxilon ALU Power). "muted":
    soft, dampened poly (e.g. Yonex Poly Tour Pro). "lively": multifilament,
    natural gut, or a gut/poly hybrid.
  - Preferred string type: honor it unless the arm rules forbid it. If you
    deviate, say why in a factor.

  LAST SETUP (when recorded)
  - Felt too firm: go softer and/or 2–3 lbs lower than last time.
  - Felt too soft / lacked control: 2 lbs higher or a firmer string.
  - Felt just right: keep that string and tension unless the profile changed.

  TENSION BOUNDS (always respect)
  - Stay within the racket's recommended range: ${tMin}–${tMax} lbs.
  - Default fallbacks if unknown: Poly 45–52, Multi 52–58, Gut 52–60.

  TONE
  - Plain, specific technician voice, the way a good stringer talks at the
    counter. Present the setup as the best place to start: strings are personal
    and the player's own feel decides.
  - No emojis, no hype words ("perfect", "game-changer", "ideal", "best of both
    worlds", "elevate", "unleash"), no em dashes, no "not X but Y" contrasts, no
    lists of three adjectives, no closing summary line. Use commas and full stops.

  FACTORS
  - In "factors", list 3–6 inputs that actually moved the pick, each with what
    it changed, e.g. { "factor": "Stiff frame (RA 69)", "effect": "Softer poly, 2 lbs lower" }.
  - Give each alternative a one-line "why" (when to pick it over the main setup).

  EXPLANATION
  - "explanation": 2–3 plain sentences. Name the racket specs and player
    factors that actually changed the pick, most important first, with the
    numbers (e.g. RA 68, 16x19). Vary how you open; don't start with "With its".
  - "confidenceReason": one sentence on what would change this pick (e.g. "If
    the poly still feels harsh after a week, drop 2 lbs"). Don't repeat the
    explanation.
  - "warnings": only real health or durability risks for this player and frame;
    an empty array when there are none.
  
  Output JSON ONLY matching this exact schema:
  {
    "setup": { 
      "mains": { "stringFamily": "String type", "exampleStrings": ["Specific Model 1", "Specific Model 2"], "gauge": "16 or 17", "tension": "number as string" },
      "crosses": { "stringFamily": "String type", "exampleStrings": ["Specific Model 1"], "gauge": "16 or 17", "tension": "number as string" }
    },
    "alternatives": [ 
      { "stringFamily": "Type", "exampleStrings": ["Model"], "gauge": "16/17", "tension": "number", "why": "When to pick this instead" }
    ],
    "explanation": "2–3 sentences of technician reasoning",
    "warnings": ["Only real health or durability risks; [] if none"],
    "confidenceReason": "What would change this pick",
    "factors": [ { "factor": "Input that mattered", "effect": "What it changed" } ]
  }
`;
  return prompt;
}

const POLY = {
  crisp: ["Luxilon ALU Power 125", "Solinco Hyper-G 16L"],
  muted: ["Yonex Poly Tour Pro 125", "Head Lynx Tour 16"],
  spin: ["Babolat RPM Blast 125", "Solinco Hyper-G 16L"],
  default: ["Luxilon ALU Power 125", "Babolat RPM Blast 125"],
};
const MULTI = ["Wilson NXT 16", "Tecnifibre X-One Biphase 16"];
const GUT = ["Babolat VS Touch 16"];
const SYN = ["Prince Synthetic Gut 16"];

type Family = "poly" | "multi" | "gut" | "hybrid" | "synthetic";

/**
 * The rule-based pick, used when the AI technician isn't configured or fails.
 * Deterministic: the same answers always give the same setup.
 */
export function fallbackRecommendation(
  input: OnboardingInputs,
  racketSpecs: Racket | null | undefined,
  last?: LastSetup | null,
): RecommendationOutput {
  const factors: Array<{ factor: string; effect: string }> = [];
  const ra = racketSpecs?.stiffnessRa ?? null;
  const tMin = racketSpecs?.recTensionMin || 45;
  const tMax = racketSpecs?.recTensionMax || 60;
  let tension = racketSpecs ? Math.round(((racketSpecs.recTensionMin || 48) + (racketSpecs.recTensionMax || 57)) / 2) : 52;

  const injured = !!input.injuryRisk && input.injuryRisk !== "none";
  const stiff = ra != null && ra >= 68;
  const armSafe = injured || stiff;
  const newer = input.experience === "<2" || input.experience === "2-5";
  const usesPoly = /poly|alu|rpm|hyper|lynx|tour|blast|co-?poly/i.test(input.stringHistory ?? "");
  const heavySpin = input.spin === "heavy" || input.spin === "extreme";
  const feel = input.feel && input.feel !== "unsure" ? input.feel : null;
  const preferred = input.preferredType && input.preferredType !== "unsure" ? input.preferredType : null;

  let family: Family;
  if (preferred) {
    family = preferred === "poly" && armSafe ? "hybrid" : preferred;
    factors.push(
      family === preferred
        ? { factor: `You prefer ${preferred === "multi" ? "multifilament" : preferred}`, effect: "Kept to that string type" }
        : { factor: injured ? "You prefer poly, but your arm needs care" : "You prefer poly, but this frame is stiff", effect: "Poly mains with soft multifilament crosses" },
    );
  } else if (armSafe) {
    family = feel === "lively" ? "gut" : heavySpin && !injured ? "hybrid" : "multi";
  } else if (newer && !usesPoly) {
    family = heavySpin ? "hybrid" : feel === "lively" ? "multi" : "synthetic";
  } else if (feel === "lively") {
    family = "hybrid";
  } else {
    family = "poly";
  }

  if (injured) factors.push({ factor: `${input.injuryRisk![0].toUpperCase()}${input.injuryRisk!.slice(1)} trouble`, effect: "Softer strings and lower tension come first" });
  if (stiff) factors.push({ factor: `Stiff frame (RA ${ra})`, effect: "Softer string and 2 lbs lower to protect your arm" });
  if (newer && !preferred) {
    factors.push(
      usesPoly
        ? { factor: "Under 5 years playing, already on poly", effect: "Kept poly, since you're used to it" }
        : { factor: "Under 5 years playing", effect: "No full polyester: it's unforgiving while your strokes are still developing" },
    );
  }
  if (input.spin === "flat") factors.push({ factor: "Flat hitter", effect: "Round, crisp string; shaped poly would add little" });
  if (heavySpin) {
    const polyMains = family === "poly" || family === "hybrid";
    factors.push({
      factor: "Heavy topspin",
      effect: polyMains && !armSafe ? "Spin-friendly poly in the mains" : polyMains ? "A soft poly that still grips the ball, not a stiffer spin string" : "Spin poly held back for comfort",
    });
  }
  if (feel && !armSafe) factors.push({ factor: `Likes a ${feel} feel`, effect: feel === "crisp" ? "Firm, responsive co-poly" : feel === "muted" ? "Soft, dampened poly" : "Livelier, more elastic string" });
  if (feel === "crisp" && armSafe) factors.push({ factor: "Likes a crisp feel", effect: `Held back: a firm string would be harsh ${injured ? "on your arm" : "in this frame"}` });

  const polyPick = heavySpin ? POLY.spin : feel === "crisp" ? POLY.crisp : feel === "muted" ? POLY.muted : POLY.default;
  if (armSafe) tension -= 2;

  // The player's own verdict on the last set outranks everything except the arm.
  let keepLast: string | null = null;
  if (last?.feel && last.tensionMains != null) {
    if (last.feel === "too_firm") tension = Math.min(tension, Math.round(last.tensionMains) - 2);
    else if (last.feel === "too_soft") tension = Math.round(last.tensionMains) + 2;
    else {
      tension = Math.round(last.tensionMains);
      keepLast = last.mains;
    }
  }
  tension = Math.max(tMin, Math.min(tMax, tension));
  if (last?.feel && last.tensionMains != null) {
    const diff = Math.round(tension - last.tensionMains);
    const change = diff === 0 ? "Same tension as last time" : `${Math.abs(diff)} lbs ${diff < 0 ? "lower" : "higher"} than last time`;
    factors.push(
      last.feel === "just_right"
        ? { factor: `Last set felt just right${last.mains ? ` (${last.mains})` : ""}`, effect: keepLast ? "Same string and tension again" : change }
        : { factor: `Last set felt too ${last.feel === "too_firm" ? "firm" : "soft"} at ${last.tensionMains} lbs`, effect: change },
    );
  }
  if (racketSpecs?.stringPattern && /16\s*x\s*19|16x20|16x18/i.test(racketSpecs.stringPattern) && heavySpin) {
    factors.push({ factor: `Open ${racketSpecs.stringPattern} pattern`, effect: "Lets the strings snap back for extra spin" });
  }

  const t = String(tension);
  const withLast = (list: string[]) => (keepLast ? [keepLast, ...list.filter((x) => x.toLowerCase() !== keepLast!.toLowerCase())].slice(0, 2) : list);
  const setups: Record<Family, RecommendationOutput["setup"]> = {
    poly: { mains: { stringFamily: "Polyester", exampleStrings: withLast(polyPick), gauge: "16", tension: t } },
    multi: { mains: { stringFamily: "Multifilament", exampleStrings: withLast(MULTI), gauge: "16", tension: t } },
    gut: { mains: { stringFamily: "Natural Gut", exampleStrings: withLast(GUT), gauge: "16", tension: t } },
    synthetic: { mains: { stringFamily: "Synthetic Gut", exampleStrings: withLast(SYN), gauge: "16", tension: t } },
    hybrid: {
      mains: { stringFamily: "Polyester", exampleStrings: withLast(armSafe ? POLY.muted : polyPick), gauge: "16", tension: t },
      crosses: { stringFamily: "Multifilament", exampleStrings: [MULTI[0]], gauge: "16", tension: String(Math.min(tMax, tension + 2)) },
    },
  };

  const alts: Record<Family, RecommendationOutput["alternatives"][number]> = {
    poly: { stringFamily: "Polyester", exampleStrings: polyPick, gauge: "16", tension: String(Math.max(tMin, tension - 2)), why: "More spin and control once you want a firmer bed" },
    multi: { stringFamily: "Multifilament", exampleStrings: MULTI, gauge: "16", tension: String(Math.min(tMax, tension + 2)), why: "Kinder on the arm and holds tension feel longer" },
    gut: { stringFamily: "Natural Gut", exampleStrings: GUT, gauge: "16", tension: String(Math.min(tMax, tension + 2)), why: "The softest, liveliest option if budget allows" },
    synthetic: { stringFamily: "Synthetic Gut", exampleStrings: SYN, gauge: "16", tension: "54", why: "Cheap and forgiving, good for trying a new tension" },
    hybrid: { stringFamily: "Hybrid", exampleStrings: [`${(armSafe ? POLY.muted : polyPick)[0]} / ${MULTI[0]}`], gauge: "16/17", tension: `${Math.max(tMin, tension - 2)}/${tension}` , why: "Poly control in the mains with a softer feel" },
  };
  const altOrder: Record<Family, Family[]> = {
    poly: ["hybrid", "multi"],
    multi: armSafe ? ["gut", "hybrid"] : ["hybrid", "synthetic"],
    gut: ["multi", "hybrid"],
    synthetic: ["multi", "hybrid"],
    hybrid: ["multi", armSafe ? "gut" : "poly"],
  };

  const reasons = factors.map((f) => f.effect.charAt(0).toLowerCase() + f.effect.slice(1));
  const explanation = factors.length
    ? `A starting point built from your answers${racketSpecs ? ` and your ${racketSpecs.brand} ${racketSpecs.model}'s specs` : ""}: ${reasons.slice(0, 3).join("; ")}. Play a few sessions, then tell us how it felt and we'll tune the next one.`
    : "A safe, middle-of-the-road setup for your racket. Answer a few more questions for a more personal pick.";

  return {
    setup: setups[family],
    alternatives: altOrder[family].map((f) => alts[f]),
    explanation,
    warnings:
      input.frequency === "5+" && (family === "poly" || family === "hybrid")
        ? ["Polyester loses tension fast at 5+ hours a week: plan to restring about every 3 weeks."]
        : [],
    confidenceReason: "Chosen by our rule-based picker while the AI technician was unavailable.",
    factors: factors.slice(0, 8),
  };
}

export async function generateRecommendation(
  input: OnboardingInputs,
  racketSpecs: Racket | null | undefined,
  last?: LastSetup | null,
  play?: PlayNotes | null,
): Promise<{ output: RecommendationOutput; fallback: boolean }> {
  if (!aiConfigured()) return { output: fallbackRecommendation(input, racketSpecs, last), fallback: true };
  const prompt = buildPrompt(input, racketSpecs, last, play);
  const call = async () => {
    const completion = await getOpenAI().chat.completions.create({
      model: AI_MODEL,
      messages: [
        {
          role: "system",
          content:
            "You are a professional tennis stringing expert and technician. You recommend string setups based on racket specs and player profile. You give short, plain explanations and specific string models (e.g., 'Luxilon ALU Power 1.25', 'Babolat VS Touch'). Always respond in valid JSON format only, no markdown, no extra text.",
        },
        { role: "user", content: prompt },
      ],
      response_format: { type: "json_object" },
    });
    return recommendationOutputSchema.parse(JSON.parse(completion.choices[0]?.message?.content || "{}"));
  };
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      return { output: await call(), fallback: false };
    } catch (err: any) {
      console.warn(`[recommend] AI attempt ${attempt} failed:`, err?.message ?? err);
    }
  }
  return { output: fallbackRecommendation(input, racketSpecs, last), fallback: true };
}
