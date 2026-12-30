import { createRequire } from "module";
import { countryName, normalisePostal } from "@shared/countries";

/**
 * Offline place lookup for every country outside the US.
 *
 * Uses GeoNames' list of the world's ~135,000 towns with 1,000+ people (via the
 * `all-the-cities` package, data CC BY 4.0, geonames.org). Nothing leaves the
 * server. Like the US ZIP lookup, it resolves to a town centre and we only ever
 * keep the town name, never anyone's coordinates.
 *
 * Postcodes outside the US aren't in this list. When a Google Maps key is set,
 * `geocodeWithPlaces` (in routes/stringers.ts) turns a postcode into a point for
 * shops; players fall back to the town they type, or to the middle of the
 * stringers Google finds, exactly as US searches for unknown places always have.
 */

export interface WorldCity {
  name: string;
  country: string;
  admin: string;
  population: number;
  lat: number;
  lng: number;
}

interface RawCity {
  name: string;
  altName: string;
  country: string;
  adminCode: string;
  population: number;
  loc: { coordinates: [number, number] };
}

/** Lower case, no accents or punctuation: "Saint-Étienne" → "saint etienne". */
export const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Local and English names GeoNames lists under the other spelling. Keys and values are normName'd. */
const ALIASES: Record<string, string> = {
  munchen: "munich", wien: "vienna", bruxelles: "brussels", brussel: "brussels", antwerp: "antwerpen", anvers: "antwerpen",
  roma: "rome", milano: "milan", napoli: "naples", torino: "turin", firenze: "florence", genova: "genoa", venezia: "venice",
  lisboa: "lisbon", "den haag": "the hague", "s gravenhage": "the hague", geneve: "geneva", genf: "geneva", cologne: "koln",
  koeln: "koln", nuremberg: "nurnberg", nuernberg: "nurnberg", muenchen: "munich", frankfurt: "frankfurt am main", seville: "sevilla",
  "ciudad de mexico": "mexico city", cdmx: "mexico city", "la coruna": "a coruna", zuerich: "zurich", praha: "prague",
  warszawa: "warsaw", kobenhavn: "copenhagen", goteborg: "gothenburg", athina: "athens",
};

/**
 * GeoNames names some big cities in English. People there (and shops' own addresses) use the
 * local name, so show that: "München", not "Munich". Both names still find the town.
 */
const LOCAL_NAME: Record<string, Record<string, string>> = {
  DE: { Munich: "München", Nuremberg: "Nürnberg", Cologne: "Köln", Hanover: "Hannover" },
  AT: { Vienna: "Wien" },
  CH: { Geneva: "Genève", Zurich: "Zürich" },
  BE: { Brussels: "Bruxelles" },
  IT: { Rome: "Roma", Milan: "Milano", Naples: "Napoli", Turin: "Torino", Florence: "Firenze", Venice: "Venezia", Genoa: "Genova" },
  PT: { Lisbon: "Lisboa" },
  ES: { Seville: "Sevilla" },
  MX: { "Mexico City": "Ciudad de México" },
  CZ: { Prague: "Praha" },
  PL: { Warsaw: "Warszawa" },
  DK: { Copenhagen: "København" },
  SE: { Gothenburg: "Göteborg" },
};

let index: { byCountry: Map<string, Map<string, WorldCity[]>>; all: WorldCity[] } | null = null;

/** Loaded on first use (about half a second, ~40 MB), then kept. US-only traffic never pays for it. */
function load() {
  if (index) return index;
  // `require` exists in the CJS production bundle; the ESM dev server needs createRequire.
  const req = typeof require === "function" ? require : createRequire(`${process.cwd()}/`);
  const raw = req("all-the-cities") as RawCity[];
  const byCountry = new Map<string, Map<string, WorldCity[]>>();
  const all: WorldCity[] = [];
  for (const r of raw) {
    const c: WorldCity = {
      name: LOCAL_NAME[r.country]?.[r.name] ?? r.name,
      country: r.country,
      admin: r.adminCode,
      population: r.population,
      lat: r.loc.coordinates[1],
      lng: r.loc.coordinates[0],
    };
    all.push(c);
    let m = byCountry.get(c.country);
    if (!m) byCountry.set(c.country, (m = new Map()));
    const names = new Set([normName(r.name), normName(c.name), ...(r.altName ? r.altName.split(",").map(normName) : [])]);
    for (const n of names) {
      if (!n) continue;
      const list = m.get(n);
      if (list) list.push(c);
      else m.set(n, [c]);
    }
  }
  index = { byCountry, all };
  return index;
}

/** The biggest town of that name in that country, or null. Accepts "Liverpool", "liverpool, uk", "München". */
export function findCity(text: string, country: string): WorldCity | null {
  const m = load().byCountry.get(country.toUpperCase());
  if (!m) return null;
  const cc = country.toUpperCase();
  // Drop the country's own name if they typed it ("Liverpool, United Kingdom", "Paris France").
  const countryWords = new Set([normName(countryName(cc, "en")), cc.toLowerCase(), ...(cc === "GB" ? ["uk", "england", "scotland", "wales", "northern ireland", "great britain"] : [])]);
  const parts = text
    .split(",")
    .map(normName)
    .filter((p) => p && !countryWords.has(p));
  const tries: string[] = [];
  for (const p of parts) {
    tries.push(p, ALIASES[p] ?? "");
    // "Paris France" without a comma.
    for (const w of countryWords) if (p.endsWith(` ${w}`)) tries.push(p.slice(0, -w.length - 1));
  }
  const best = (list: WorldCity[]) => list.reduce((a, b) => (b.population > a.population ? b : a));
  for (const t of tries) {
    if (!t) continue;
    const hit = m.get(t) ?? m.get(ALIASES[t] ?? "");
    if (hit?.length) return best(hit);
  }
  // "Frankfurt" → "Frankfurt am Main": a unique-enough prefix, biggest town wins.
  for (const t of tries) {
    if (!t || t.length < 4) continue;
    const prefixed = [...m.entries()].filter(([k]) => k.startsWith(`${t} `)).flatMap(([, v]) => v);
    if (prefixed.length) return best(prefixed);
  }
  return null;
}

/** The nearest town to a point anywhere in the world (only to name "your location"; the point is then dropped). */
const nearCache = new Map<string, WorldCity | null>();
export function nearestCity(lat: number, lng: number): WorldCity | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  if (nearCache.has(key)) return nearCache.get(key)!;
  const cos = Math.cos((lat * Math.PI) / 180);
  let best: WorldCity | null = null;
  let bestD = Infinity;
  for (const c of load().all) {
    const dLat = c.lat - lat;
    if (dLat > 1 || dLat < -1) continue;
    const dLng = (c.lng - lng) * cos;
    // Prefer a real town over a hamlet a few hundred metres closer.
    const d = (dLat * dLat + dLng * dLng) / (c.population >= 15000 ? 2 : 1);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  const out = best && bestD < 0.5 ? best : null;
  if (nearCache.size > 5000) nearCache.clear();
  nearCache.set(key, out);
  return out;
}

/** Does this text look like a postcode in that country (and not a town name)? */
export function looksLikePostcode(text: string, country: string): boolean {
  const v = text.trim();
  if (!/\d/.test(v)) return false;
  const n = normalisePostal(country, v);
  return !!n;
}
