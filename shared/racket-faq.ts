import { stringGuidance } from "./string-guidance";

/**
 * Specs and questions on a racket's public page. Shared so the visible page and
 * the server's structured data say exactly the same thing.
 */
export interface RacketFacts {
  brand: string;
  model: string;
  headSize: number | null;
  stringPattern: string | null;
  weightUnstrung: number | null;
  balance: string | null;
  stiffnessRa: number | null;
  beamWidth: string | null;
  recTensionMin: number | null;
  recTensionMax: number | null;
  year: number | null;
}

/** Shops we use as a racket's source. Prince publishes no specs, so its 2026 Tours link to a shop page. */
const SHOP_HOSTS = ["www.extreme-tennis.eu"];

/** The label for a racket's source link: says so when the numbers came from a shop, not the maker. */
export const sourceTitle = (url: string) => (SHOP_HOSTS.some((h) => url.startsWith(`https://${h}/`)) ? "Specs on a shop's page" : "Manufacturer details");

export const racketTension = (r: RacketFacts) => (r.recTensionMin && r.recTensionMax ? `${r.recTensionMin}–${r.recTensionMax} lbs` : null);

export function racketSpecs(r: RacketFacts): Array<[string, string]> {
  const rows: Array<[string, string | null]> = [
    ["Head size", r.headSize ? `${r.headSize} sq in` : null],
    ["String pattern", r.stringPattern],
    ["Weight (unstrung)", r.weightUnstrung ? `${r.weightUnstrung} g` : null],
    ["Balance", r.balance],
    ["Stiffness", r.stiffnessRa != null ? `RA ${r.stiffnessRa}` : null],
    ["Beam width", r.beamWidth],
    ["Recommended tension", racketTension(r)],
    ["Year", r.year ? String(r.year) : null],
  ];
  return rows.filter((x): x is [string, string] => !!x[1]);
}

export function racketFaq(r: RacketFacts): Array<{ q: string; a: string }> {
  const name = `${r.brand} ${r.model}`;
  const tension = racketTension(r);
  const guidance = stringGuidance(r.stiffnessRa, r.headSize);
  return [
    ...(tension
      ? [
          {
            q: `What tension should I string the ${name} at?`,
            a: `${r.brand} recommends ${tension}. Within that range, go lower for more power and comfort, higher for more control. Polyester is usually strung a few pounds lower than multifilament.`,
          },
        ]
      : []),
    ...(guidance.length ? [{ q: `What strings suit the ${name}?`, a: guidance.map((g) => `${g.type}: ${g.reason}`).join(" ") }] : []),
  ];
}
