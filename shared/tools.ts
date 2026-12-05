import { restringIntervalDays } from "./reminders";

/**
 * The free calculators (/tools/string-tension, /tools/restring-frequency).
 * Plain, stated rules of thumb that stringers use, shared by the page and the
 * server (which sends the same FAQ as structured data). Not a replacement for
 * the full AI setup, which links from each result.
 */

export type ToolStringType = "polyester" | "multifilament" | "synthetic gut" | "natural gut" | "hybrid";
export const TOOL_STRING_TYPES: Array<{ value: ToolStringType; label: string }> = [
  { value: "polyester", label: "Polyester / co-poly" },
  { value: "multifilament", label: "Multifilament" },
  { value: "synthetic gut", label: "Synthetic gut" },
  { value: "natural gut", label: "Natural gut" },
  { value: "hybrid", label: "Hybrid (poly mains, soft crosses)" },
];

export interface TensionInput {
  /** The racket's printed range in lbs. Defaults to 50–60, the most common range. */
  min?: number | null;
  max?: number | null;
  string: ToolStringType;
  goal: "power" | "balanced" | "control";
  swing: "slow" | "medium" | "fast";
  armPain: boolean;
}

export interface TensionResult {
  mains: number;
  crosses: number;
  range: { min: number; max: number };
  reasons: string[];
}

export const lbsToKg = (lbs: number) => Math.round(lbs * 0.4536 * 10) / 10;

export function recommendTension(i: TensionInput): TensionResult {
  const ok = (n: number | null | undefined) => (n && n >= 30 && n <= 85 ? n : null);
  let lo = ok(i.min);
  let hi = ok(i.max);
  if (lo && hi && lo > hi) [lo, hi] = [hi, lo]; // typed the wrong way round
  const min = lo ?? (hi ? hi - 10 : 50);
  const max = hi ?? (lo ? lo + 10 : 60);
  const reasons: string[] = [];
  let t = (min + max) / 2;
  reasons.push(`Start in the middle of the racket's range (${min}–${max} lbs): ${round(t)} lbs.`);

  if (i.string === "polyester") {
    t -= 4;
    reasons.push("Polyester is stiffer, so stringers usually go about 4 lbs lower than for softer strings.");
  } else if (i.string === "hybrid") {
    t -= 2;
    reasons.push("Poly mains in a hybrid: about 2 lbs lower than a full bed of soft string.");
  } else if (i.string === "natural gut") {
    reasons.push("Natural gut holds tension best and can be strung in the normal range.");
  }
  if (i.goal === "control") {
    t += 2;
    reasons.push("For more control, go a little tighter: +2 lbs.");
  } else if (i.goal === "power") {
    t -= 2;
    reasons.push("For more power and a bigger sweet spot, go a little looser: −2 lbs.");
  }
  if (i.swing === "fast") {
    t += 1;
    reasons.push("A fast swing makes its own power, so a touch tighter helps keep the ball in: +1 lb.");
  } else if (i.swing === "slow") {
    t -= 1;
    reasons.push("A slower swing gets free depth from a looser bed: −1 lb.");
  }
  if (i.armPain) {
    t -= 2;
    reasons.push("Arm, elbow or shoulder pain: lower tension and a soft string take shock off the arm (−2 lbs).");
  }

  // Stay within reach of the printed range: poly is often strung a few pounds under it, never far over.
  const mains = clamp(round(t), min - 5, max);
  const crossDrop = i.string === "polyester" || i.string === "hybrid" ? 2 : 0;
  const crosses = clamp(mains - crossDrop, min - 7, max);
  if (crossDrop) reasons.push("Crosses 2 lbs below the mains is a common stringer default with poly.");
  if (mains < min) {
    reasons.push(
      i.string === "polyester" || i.string === "hybrid"
        ? `That's below the printed ${min} lbs minimum, which is normal for poly. Ask your stringer if you're unsure.`
        : `That's below the printed ${min} lbs minimum. Ask your stringer before going that low.`,
    );
  }
  return { mains, crosses, range: { min, max }, reasons };
}

export interface FrequencyInput {
  hoursPerWeek: number;
  string: ToolStringType;
}

export interface FrequencyResult {
  days: number;
  weeks: number;
  perYear: number;
  playableHours: number;
  reasons: string[];
}

/** Same maths as the app's restring reminders (shared/reminders.ts). */
export function restringFrequency(i: FrequencyInput): FrequencyResult {
  const hours = clamp(i.hoursPerWeek || 3, 0.5, 40);
  const mains = i.string === "polyester" || i.string === "hybrid" ? "polyester" : "multifilament";
  const days = restringIntervalDays({ hoursPerWeek: hours, mains });
  const playableHours = mains === "polyester" ? 20 : 40;
  return {
    days,
    weeks: Math.max(1, Math.round(days / 7)),
    perYear: Math.max(1, Math.round(365 / days)),
    playableHours,
    reasons: [
      mains === "polyester"
        ? "Polyester (and poly mains in a hybrid) goes dead after about 20 hours of play: it loses tension and bite before it breaks."
        : "Multifilament, synthetic gut and natural gut last about 40 hours of play before they lose their feel.",
      `At ${round(hours)} hour${hours === 1 ? "" : "s"} a week that's about every ${Math.max(1, Math.round(days / 7))} week${Math.round(days / 7) === 1 ? "" : "s"}.`,
      "The old rule of thumb, restring as many times a year as you play each week, is a good minimum.",
    ],
  };
}

export const TENSION_FAQ: Array<{ q: string; a: string }> = [
  { q: "What tension should I string my tennis racket at?", a: "Start in the middle of the range printed on your racket (often 50–60 lbs). Go lower for more power and comfort, higher for more control. Polyester is usually strung about 4 lbs lower than softer strings." },
  { q: "Does lower tension give more power?", a: "Yes. A looser string bed stretches more and returns more energy to the ball, and it feels softer. A tighter bed gives more control and a crisper feel, with a smaller sweet spot." },
  { q: "What tension is best for tennis elbow?", a: "Lower tension and a soft string (multifilament or natural gut) put the least shock into your arm. Try the bottom of your racket's range and avoid stiff polyester." },
  { q: "Should crosses be strung lower than mains?", a: "Many stringers string crosses about 2 lbs lower than mains, especially with polyester or a hybrid. With a soft string, the same tension for both is fine." },
  { q: "How do I convert lbs to kg for string tension?", a: "Multiply by 0.4536. For example, 52 lbs is about 23.6 kg." },
];

export const FREQUENCY_FAQ: Array<{ q: string; a: string }> = [
  { q: "How often should I restring my tennis racket?", a: "Polyester goes dead after about 20 hours of play and softer strings after about 40. If you play 3 hours a week with poly, that's roughly every 7 weeks. The minimum rule of thumb: restring as many times a year as you play each week." },
  { q: "How do I know my strings are dead?", a: "The ball flies longer or lower than usual, you get less spin, the strings move and don't snap back, and the bed feels harsh or dull. Dead strings play worse long before they break." },
  { q: "Do strings lose tension if I don't play?", a: "Yes. Strings lose tension over time even in the bag, polyester most of all. A racket strung months ago and not used will play looser than when it left the machine." },
  { q: "How much does it cost to restring a racket?", a: "Labour is usually $15–$30 per racket in the US, plus the string ($8–$45 for a set depending on the type). Natural gut costs the most." },
];

const round = (n: number) => Math.round(n * 2) / 2;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
