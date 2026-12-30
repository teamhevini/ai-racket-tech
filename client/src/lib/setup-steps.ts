/** The setup questions, in order. `sub`: the question has a line of help under it. */
export type StepId = "racket" | "level" | "experience" | "playstyle" | "spin" | "goals" | "feel" | "swing" | "injury" | "frequency" | "history";

export const STEPS: Array<{ id: StepId; sub?: boolean }> = [
  { id: "racket", sub: true },
  { id: "level" },
  { id: "experience", sub: true },
  { id: "playstyle" },
  { id: "spin", sub: true },
  { id: "goals", sub: true },
  { id: "feel" },
  { id: "swing" },
  { id: "injury", sub: true },
  { id: "frequency" },
  { id: "history", sub: true },
];

/**
 * A beginner can't say how much spin they hit or how strings should feel, so they aren't asked.
 * Years played and arm pain stay: those two keep stiff strings away from new players.
 */
const BEGINNER: StepId[] = ["racket", "level", "experience", "goals", "injury", "frequency"];
const BEGINNER_STEPS = STEPS.filter((s) => BEGINNER.includes(s.id));

/** Both lists start with the racket and the level, so the player's place holds when the level changes the list. */
export const stepsFor = (level: string) => (level === "beginner" ? BEGINNER_STEPS : STEPS);

/** Tension is always sent in pounds; "24" or "24/23" typed in kilograms is converted. */
export const kgToLbs = (v: string) => v.replace(/\d+(\.\d+)?/g, (n) => String(Math.round(Number(n) * 2.20462)));
