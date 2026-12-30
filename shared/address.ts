/**
 * Split a one-line US address from Google ("1 Court Rd, Portland, OR 97214, USA")
 * into the parts the shop form asks for. Anything it can't place is left out,
 * never guessed.
 */
export function parseUsAddress(raw: string | null | undefined): { street: string | null; city: string | null; state: string | null; zip: string | null } {
  const empty = { street: null, city: null, state: null, zip: null };
  if (!raw) return empty;
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((p) => !/^(usa|us|united states)$/i.test(p));
  if (!parts.length) return empty;
  // "OR 97214" / "OR" / "97214"
  const last = parts[parts.length - 1];
  const m = last.match(/^([A-Za-z]{2})?\s*(\d{5})?(?:-\d{4})?$/);
  if (m && (m[1] || m[2])) {
    parts.pop();
    const city = parts.length ? parts.pop()! : null;
    return { street: parts.length ? parts.join(", ") : null, city, state: m[1]?.toUpperCase() ?? null, zip: m[2] ?? null };
  }
  // No state/ZIP at the end: treat a two-part address as "street, city".
  if (parts.length >= 2) {
    const city = parts.pop()!;
    return { street: parts.join(", "), city, state: null, zip: null };
  }
  return { ...empty, city: parts[0] };
}

// ─── Any country ────────────────────────────────────────────────────────────

import { ALL_COUNTRIES, countryName, normalisePostal } from "./countries";

let names: Map<string, string> | null = null;
/** "united kingdom", "uk", "deutschland", "espana"… → ISO code, in the languages 10IS speaks and the local ones. */
function countryByName(): Map<string, string> {
  if (names) return names;
  names = new Map([
    ["usa", "US"], ["us", "US"], ["united states", "US"], ["united states of america", "US"],
    ["uk", "GB"], ["england", "GB"], ["scotland", "GB"], ["wales", "GB"], ["northern ireland", "GB"], ["great britain", "GB"],
  ]);
  const langs = ["en", "es", "fr", "de", "it", "nl", "pt"];
  for (const code of ALL_COUNTRIES) {
    for (const l of langs) names.set(fold(countryName(code, l)), code);
  }
  // Local names Google uses in addresses.
  for (const [n, c] of Object.entries({ "osterreich": "AT", "schweiz": "CH", "suisse": "CH", "svizzera": "CH", "belgie": "BE", "belgique": "BE", "nederland": "NL", "italia": "IT", "espana": "ES", "mexico": "MX", "deutschland": "DE", "eire": "IE", "danmark": "DK", "sverige": "SE", "norge": "NO", "polska": "PL", "cesko": "CZ" })) names.set(n, c);
  return names;
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Split a one-line address from Google in any country into the shop form's parts,
 * and say which country it's in (null when it doesn't say). US addresses parse
 * exactly as parseUsAddress does. Anything it can't place is left out, never guessed.
 *
 *   "1 Court Rd, Portland, OR 97214, USA"      → US, Portland, OR, 97214
 *   "12 Bold St, Liverpool L1 4DS, UK"         → GB, Liverpool, L1 4DS
 *   "Leopoldstraße 1, 80802 München, Germany"  → DE, München, 80802
 */
export function parseAddress(raw: string | null | undefined): { street: string | null; city: string | null; state: string | null; zip: string | null; country: string | null } {
  const empty = { street: null, city: null, state: null, zip: null, country: null };
  if (!raw) return empty;
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!parts.length) return empty;
  const country = countryByName().get(fold(parts[parts.length - 1])) ?? null;
  if (country) parts.pop();
  if (!country || country === "US" || country === "PR") {
    const us = parseUsAddress(parts.join(", "));
    // Without a country, only a real "ST 12345" ending says it's American.
    const looksUs = !!us.state && !!us.zip;
    return { ...us, country: country ?? (looksUs ? "US" : null) };
  }
  if (!parts.length) return { ...empty, country };
  // The last part holds the town and postcode, in either order ("Liverpool L1 4DS", "80802 München").
  const last = parts.pop()!;
  const tokens = last.split(/\s+/);
  let zip: string | null = null;
  let city = last;
  outer: for (let n = Math.min(2, tokens.length); n >= 1; n--) {
    for (const i of [tokens.length - n, 0]) {
      if (i < 0) continue;
      const cand = tokens.slice(i, i + n).join(" ");
      const tidy = /\d/.test(cand) ? normalisePostal(country, cand) : null;
      if (tidy) {
        zip = tidy;
        city = [...tokens.slice(0, i), ...tokens.slice(i + n)].join(" ").trim();
        break outer;
      }
    }
  }
  // A province or state code ("ON", "VIC"): the town is in the part before, or just ahead of it.
  let state: string | null = null;
  const region = /^(.*?)\s*\b([A-Z]{2,3})$/.exec(city);
  if (region && (country === "CA" || country === "AU")) {
    state = region[2];
    city = region[1];
  }
  // No town left means it was the part before ("…, Liverpool, L1 4DS" / "…, Toronto, ON M5X 1A9").
  if (!city && parts.length >= 2) city = parts.pop()!;
  return { street: parts.length ? parts.join(", ") : null, city: city || null, state, zip, country };
}
