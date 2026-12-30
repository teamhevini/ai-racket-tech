import zipcodes from "zipcodes";
import { countryName, countryOf, isUS, normalisePostal } from "@shared/countries";
import { findCity, nearestCity } from "./world";

/**
 * Offline US place lookup (ZIP ↔ city/state ↔ centroid) from the `zipcodes` dataset.
 * Nothing leaves the server and no geocoding API is called. We only ever keep the
 * city/state/ZIP a person typed or was resolved to — never their coordinates.
 */

export interface Place {
  zip: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  /** ISO country. Missing on US places built before 10IS went worldwide; treat that as "US". */
  country?: string;
}

interface ZipcodesModule {
  lookup(zip: string | number): (Place & { country: string }) | undefined;
  lookupByName(city: string, state: string): Array<Place & { country: string }>;
  codes: Record<string, Place & { country: string }>;
  states: { abbr: Record<string, string>; normalize(s: string): string };
}

// ~5 MB of ZIP data, loaded once at startup (works the same in the ESM dev server and the CJS bundle).
const zc = (): ZipcodesModule => zipcodes as unknown as ZipcodesModule;

export const US_STATES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  PR: "Puerto Rico",
};

/** Census FIPS codes, which is how us-atlas identifies each state shape. */
export const STATE_FIPS: Record<string, string> = {
  AL: "01", AK: "02", AZ: "04", AR: "05", CA: "06", CO: "08", CT: "09", DE: "10", DC: "11", FL: "12", GA: "13",
  HI: "15", ID: "16", IL: "17", IN: "18", IA: "19", KS: "20", KY: "21", LA: "22", ME: "23", MD: "24", MA: "25",
  MI: "26", MN: "27", MS: "28", MO: "29", MT: "30", NE: "31", NV: "32", NH: "33", NJ: "34", NM: "35", NY: "36",
  NC: "37", ND: "38", OH: "39", OK: "40", OR: "41", PA: "42", RI: "44", SC: "45", SD: "46", TN: "47", TX: "48",
  UT: "49", VT: "50", VA: "51", WA: "53", WV: "54", WI: "55", WY: "56", PR: "72",
};

const STATE_BY_NAME = new Map(Object.entries(US_STATES).map(([abbr, name]) => [name.toLowerCase(), abbr]));

export function normaliseState(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();
  if (/^[A-Za-z]{2}$/.test(s) && US_STATES[s.toUpperCase()]) return s.toUpperCase();
  return STATE_BY_NAME.get(s.toLowerCase()) ?? null;
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

function toPlace(p: Place | undefined): Place | null {
  if (!p || !US_STATES[p.state]) return null;
  return { zip: String(p.zip), city: titleCase(p.city), state: p.state, latitude: Number(p.latitude), longitude: Number(p.longitude), country: "US" };
}

/** City → the most central ZIP we know for it (first listed), cached. */
const cityCache = new Map<string, Place | null>();
export function lookupCity(city: string, state: string): Place | null {
  const key = `${city.toLowerCase()}|${state}`;
  if (cityCache.has(key)) return cityCache.get(key)!;
  const matches = zc().lookupByName(city.trim(), state).filter((m) => m.country === "US");
  let place: Place | null = null;
  if (matches.length) {
    // Average every ZIP in the city so the dot sits in the middle of town, ignoring
    // bad records (the dataset has a few with a flipped sign, e.g. 10200 in New York)
    // by dropping anything more than a degree from the median point.
    const median = (xs: number[]) => {
      const v = [...xs].sort((a, b) => a - b);
      return v[Math.floor(v.length / 2)];
    };
    const mLat = median(matches.map((m) => Number(m.latitude)));
    const mLng = median(matches.map((m) => Number(m.longitude)));
    const near = matches.filter((m) => Math.abs(Number(m.latitude) - mLat) <= 1 && Math.abs(Number(m.longitude) - mLng) <= 1);
    const lat = near.reduce((a, m) => a + Number(m.latitude), 0) / near.length;
    const lng = near.reduce((a, m) => a + Number(m.longitude), 0) / near.length;
    place = { ...toPlace(near[0])!, latitude: lat, longitude: lng };
  }
  cityCache.set(key, place);
  return place;
}

/** Index of city name → states it exists in, built lazily for "Austin" style searches. */
let cityIndex: Map<string, Array<{ state: string; zips: number }>> | null = null;
function cities() {
  if (cityIndex) return cityIndex;
  cityIndex = new Map();
  for (const p of Object.values(zc().codes)) {
    if (p.country !== "US" || !US_STATES[p.state]) continue;
    const k = p.city.toLowerCase();
    const list = cityIndex.get(k) ?? [];
    const hit = list.find((x) => x.state === p.state);
    if (hit) hit.zips++;
    else list.push({ state: p.state, zips: 1 });
    cityIndex.set(k, list);
  }
  return cityIndex;
}

/**
 * Resolve free text ("97214", "Austin, TX", "Portland Oregon", "boston") to a US place.
 * Ambiguous bare city names go to the state where that city has the most ZIPs
 * (Portland → OR, not ME). Returns null when nothing sensible matches.
 */
export function resolvePlace(text: string | null | undefined): Place | null {
  if (!text) return null;
  const raw = text.trim().slice(0, 120);
  const zip = raw.match(/\b(\d{5})(?:-\d{4})?\b/);
  if (zip) {
    const p = toPlace(zc().lookup(zip[1]));
    if (p) return p;
  }
  const cleaned = raw.replace(/\b(usa|us|united states)\b\.?/gi, "").replace(/\d+/g, "").replace(/\s+/g, " ").trim();
  // "City, ST" / "City, State" / "City ST"
  const parts = cleaned.split(",").map((s) => s.trim()).filter(Boolean);
  const tryCityState = (city: string, st: string | null) => (st ? lookupCity(city, st) : null);
  if (parts.length >= 2) {
    const st = normaliseState(parts[parts.length - 1]);
    const hit = tryCityState(parts[parts.length - 2], st);
    if (hit) return hit;
  }
  const words = cleaned.replace(/,/g, " ").split(" ").filter(Boolean);
  for (let n = 2; n >= 1; n--) {
    if (words.length > n) {
      const st = normaliseState(words.slice(-n).join(" "));
      const hit = tryCityState(words.slice(0, -n).join(" "), st);
      if (hit) return hit;
    }
  }
  const candidates = cities().get(cleaned.replace(/,/g, "").trim().toLowerCase());
  if (candidates?.length) {
    const best = [...candidates].sort((a, b) => b.zips - a.zips)[0];
    return lookupCity(cleaned.replace(/,/g, "").trim(), best.state);
  }
  return null;
}

/**
 * Nearest ZIP centroid to a point. Used only to turn "use my location" into a city;
 * the coordinates themselves are discarded. Rounded so nearby calls share a cache entry.
 */
const nearCache = new Map<string, Place | null>();
export function nearestPlace(lat: number, lng: number): Place | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  if (nearCache.has(key)) return nearCache.get(key)!;
  let best: Place | undefined;
  let bestD = Infinity;
  const cos = Math.cos((lat * Math.PI) / 180);
  for (const p of Object.values(zc().codes)) {
    if (p.country !== "US") continue;
    const dLat = Number(p.latitude) - lat;
    const dLng = (Number(p.longitude) - lng) * cos;
    const d = dLat * dLat + dLng * dLng;
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  // More than ~1.5° away means they're not in the US.
  const place = best && bestD < 2.25 ? toPlace(best) : null;
  if (nearCache.size > 5000) nearCache.clear();
  nearCache.set(key, place);
  return place;
}

/** Every ZIP in a city (for the preview demo seed, which spreads players across a city). */
export function zipsForCity(city: string, state: string): string[] {
  return zc()
    .lookupByName(city.trim(), state)
    .filter((m) => m.country === "US")
    .map((m) => String(m.zip));
}

// ─── Worldwide ──────────────────────────────────────────────────────────────

/**
 * Resolve typed text to a place in a given country. The US goes through the
 * ZIP lookup above, unchanged; everywhere else uses the offline world town list.
 * A postcode outside the US is kept as typed (tidied), with its town centre
 * coming from the town they also typed, if any. Never guesses another country:
 * "Liverpool" in GB is Liverpool, England, never Liverpool, NY.
 */
export function resolvePlaceIn(text: string | null | undefined, country: string | null | undefined): Place | null {
  if (!text) return null;
  const cc = countryOf(country);
  if (isUS(cc)) return resolvePlace(text);
  const raw = text.trim().slice(0, 120);
  // A postcode with a town after it ("L1 8JQ Liverpool", "80331 München"): keep both.
  const tokens = raw.split(/[,\s]+/).filter(Boolean);
  let postcode: string | null = null;
  for (let n = Math.min(2, tokens.length); n >= 1 && !postcode; n--) {
    for (let i = 0; i + n <= tokens.length; i++) {
      const cand = tokens.slice(i, i + n).join(" ");
      const p = /\d/.test(cand) ? normalisePostal(cc, cand) : null;
      if (p) {
        postcode = p;
        break;
      }
    }
  }
  const townText = postcode ? raw.replace(new RegExp(postcode.replace(/\s/g, "\\s*"), "i"), " ").replace(/\s+/g, " ").trim() : raw;
  const city = townText ? findCity(townText, cc) : null;
  if (!city) return null;
  return { zip: postcode ?? "", city: city.name, state: city.admin, latitude: city.lat, longitude: city.lng, country: cc };
}

/**
 * "Use my location" anywhere: a US ZIP centroid if it's in the US, otherwise the nearest town.
 * Near a border both can match (Toronto is within reach of a New York ZIP), so the closer one wins:
 * someone in Toronto, Vancouver or Tijuana is placed in their own country, not across the border.
 */
export function nearestPlaceAnywhere(lat: number, lng: number): Place | null {
  const us = nearestPlace(lat, lng);
  const c = nearestCity(lat, lng);
  const abroad = c && c.country !== "US" ? c : null;
  if (us && abroad) {
    const cos = Math.cos((lat * Math.PI) / 180);
    const d2 = (pLat: number, pLng: number) => (pLat - lat) ** 2 + ((pLng - lng) * cos) ** 2;
    if (d2(us.latitude, us.longitude) <= d2(abroad.lat, abroad.lng)) return us;
  } else if (us) {
    return us;
  }
  return abroad ? { zip: "", city: abroad.name, state: abroad.admin, latitude: abroad.lat, longitude: abroad.lng, country: abroad.country } : null;
}

/** "Portland, OR" in the US (as always); "Liverpool, United Kingdom" elsewhere. */
export function placeLabelFor(p: Pick<Place, "city" | "state" | "country">, locale = "en"): string {
  return isUS(p.country) ? `${p.city}, ${p.state}` : `${p.city}, ${countryName(countryOf(p.country), locale)}`;
}
