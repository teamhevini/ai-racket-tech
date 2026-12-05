/** Plain-English string guidance from frame specs (carried over from v1). */
export function stringGuidance(ra: number | null, headSize: number | null) {
  const recs: { type: string; reason: string }[] = [];
  if (ra != null) {
    if (ra < 60) recs.push({ type: "Natural gut or multifilament", reason: "Low-stiffness frame — lively strings keep the feel responsive and arm-friendly." });
    else if (ra <= 67) recs.push({ type: "Polyester or a gut/poly hybrid", reason: "Mid-range stiffness suits both control-oriented poly and hybrid setups." });
    else recs.push({ type: "Soft multifilament or arm-friendly poly", reason: "Stiff frame — softer strings reduce the shock sent to your arm." });
  }
  if (headSize != null) {
    if (headSize < 95) recs.push({ type: "Higher tension, control strings", reason: "Small head — a tighter bed gives precision and feel." });
    else if (headSize <= 100) recs.push({ type: "Balanced tension, versatile setup", reason: "Mid head size suits most strings at standard tension." });
    else if (headSize <= 107) recs.push({ type: "Mid tension, power strings", reason: "Midplus head — slightly lower tension boosts the natural launch." });
    else recs.push({ type: "Low tension, power strings", reason: "Large head — a looser bed enlarges the sweet spot." });
  }
  return recs;
}
