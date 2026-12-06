/**
 * Countries: everything 10IS needs to know to work outside the US.
 *
 * Shared by the server (validation, place lookup, consent rules) and the client
 * (forms, prices, distances). A missing or null country always means the United
 * States, because every account and shop from before 10IS opened worldwide is
 * American. That one rule is what keeps existing US data working unchanged.
 */

export type CountryCode = string; // ISO 3166-1 alpha-2, upper case ("US", "GB")
export type DistanceUnit = "mi" | "km";
export type TensionUnit = "lbs" | "kg";

export const DEFAULT_COUNTRY = "US";

/** Every ISO 3166-1 country. Anyone anywhere can sign up; the table below only sets better defaults. */
export const ALL_COUNTRIES: readonly CountryCode[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO " +
  "CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN " +
  "HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML " +
  "MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA " +
  "SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN " +
  "VU WF WS YE YT ZA ZM ZW"
).split(" ");

const ALL = new Set(ALL_COUNTRIES);

/**
 * EU and EEA countries, the UK and Switzerland: where GDPR (or the UK and Swiss
 * versions of it) applies. Marketing opt-ins start unticked here and analytics
 * cookies wait for a yes.
 */
export const GDPR_COUNTRIES = new Set(
  "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH GG JE IM GI".split(" "),
);

const EURO = "AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES AD MC SM VA ME XK".split(" ");
const CURRENCY: Record<string, string> = {
  ...Object.fromEntries(EURO.map((c) => [c, "EUR"])),
  US: "USD", PR: "USD", GB: "GBP", GG: "GBP", JE: "GBP", IM: "GBP", CH: "CHF", LI: "CHF", NO: "NOK", SE: "SEK", DK: "DKK",
  IS: "ISK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", CA: "CAD", AU: "AUD", NZ: "NZD", MX: "MXN", AR: "ARS", BR: "BRL",
  CL: "CLP", CO: "COP", PE: "PEN", UY: "UYU", JP: "JPY", KR: "KRW", CN: "CNY", HK: "HKD", TW: "TWD", SG: "SGD", IN: "INR",
  ZA: "ZAR", AE: "AED", SA: "SAR", IL: "ILS", TR: "TRY", TH: "THB", MY: "MYR", ID: "IDR", PH: "PHP",
};

/** Currencies a shop can price in. Anything else, it picks the nearest of these. */
export const SHOP_CURRENCIES = ["USD", "GBP", "EUR", "CAD", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "MXN", "ARS", "BRL", "JPY", "ZAR", "AED", "SGD", "INR"] as const;

/** Where people measure in miles. Everywhere else: kilometres. */
const MILES = new Set(["US", "GB", "PR", "LR", "MM", "GG", "JE", "IM"]);
/** Where stringers talk in pounds. Elsewhere tension is quoted in kilograms (we show both). */
const POUNDS = new Set(["US", "PR", "GB", "IE", "CA", "AU", "NZ", "GG", "JE", "IM"]);

interface Postal {
  /** Which word people use: decides the form label. */
  kind: "zip" | "postcode";
  re: RegExp;
  example: string;
  /** Tidy a valid code for display and storage. */
  format?: (v: string) => string;
}

const digits = (n: number, example: string): Postal => ({ kind: "postcode", re: new RegExp(`^\\d{${n}}$`), example });
const spaceBeforeLast3 = (v: string) => v.replace(/\s+/g, "").toUpperCase().replace(/^(.+)(.{3})$/, "$1 $2");

const POSTAL: Record<string, Postal> = {
  US: { kind: "zip", re: /^\d{5}(-\d{4})?$/, example: "97214" },
  PR: { kind: "zip", re: /^\d{5}(-\d{4})?$/, example: "00901" },
  // A full postcode, or just the first half ("L1"), which is all some shops want to share.
  GB: { kind: "postcode", re: /^([A-Z]{1,2}\d[A-Z\d]?)(\s*\d[A-Z]{2})?$/i, example: "L1 8JQ", format: (v) => (/\d[A-Z]{2}$/i.test(v.replace(/\s/g, "")) && v.replace(/\s/g, "").length > 4 ? spaceBeforeLast3(v) : v.toUpperCase().trim()) },
  IE: { kind: "postcode", re: /^[A-Z]\d[\dW]\s*[A-Z\d]{4}$/i, example: "D02 X285", format: (v) => v.replace(/\s+/g, "").toUpperCase().replace(/^(.{3})(.{4})$/, "$1 $2") },
  CA: { kind: "postcode", re: /^[A-Z]\d[A-Z]\s*\d[A-Z]\d$/i, example: "M5V 2T6", format: spaceBeforeLast3 },
  NL: { kind: "postcode", re: /^\d{4}\s*[A-Z]{2}$/i, example: "1012 AB", format: (v) => v.replace(/\s+/g, "").toUpperCase().replace(/^(\d{4})/, "$1 ") },
  SE: { kind: "postcode", re: /^\d{3}\s*\d{2}$/, example: "114 55", format: (v) => v.replace(/\s+/g, "").replace(/^(\d{3})/, "$1 ") },
  PT: { kind: "postcode", re: /^\d{4}-\d{3}$/, example: "1100-148" },
  PL: { kind: "postcode", re: /^\d{2}-\d{3}$/, example: "00-950" },
  JP: { kind: "postcode", re: /^\d{3}-?\d{4}$/, example: "100-0001" },
  BR: { kind: "postcode", re: /^\d{5}-?\d{3}$/, example: "01310-100" },
  AR: { kind: "postcode", re: /^([A-Z]\d{4}[A-Z]{3}|\d{4})$/i, example: "C1425" },
  DE: digits(5, "80331"), FR: digits(5, "75001"), ES: digits(5, "28001"), IT: digits(5, "00184"), MX: digits(5, "06600"),
  FI: digits(5, "00100"), GR: { kind: "postcode", re: /^\d{3}\s?\d{2}$/, example: "105 57" },
  AU: digits(4, "3000"), NZ: digits(4, "1010"), AT: digits(4, "1010"), CH: digits(4, "8001"), BE: digits(4, "1000"),
  DK: digits(4, "1050"), NO: digits(4, "0150"), LU: { kind: "postcode", re: /^(L-?)?\d{4}$/i, example: "1009" }, ZA: digits(4, "8001"),
};

/** Upper-case ISO code, or the default when it's missing or not a country. */
export function countryOf(raw: string | null | undefined): CountryCode {
  const c = (raw ?? "").trim().toUpperCase();
  return ALL.has(c) ? c : DEFAULT_COUNTRY;
}

export const isCountry = (raw: string | null | undefined) => !!raw && ALL.has(raw.trim().toUpperCase());
export const isUS = (raw: string | null | undefined) => countryOf(raw) === "US" || countryOf(raw) === "PR";
export const isGdpr = (raw: string | null | undefined) => GDPR_COUNTRIES.has(countryOf(raw));
export const currencyFor = (raw: string | null | undefined) => CURRENCY[countryOf(raw)] ?? "USD";
export const distanceUnitFor = (raw: string | null | undefined): DistanceUnit => (MILES.has(countryOf(raw)) ? "mi" : "km");
export const tensionUnitFor = (raw: string | null | undefined): TensionUnit => (POUNDS.has(countryOf(raw)) ? "lbs" : "kg");

/** What the postal-code box is called and what goes in it. Countries we don't know take any code, or none. */
export function postalFor(raw: string | null | undefined): { kind: "zip" | "postcode"; example: string | null; known: boolean } {
  const p = POSTAL[countryOf(raw)];
  return p ? { kind: p.kind, example: p.example, known: true } : { kind: "postcode", example: null, known: false };
}

/** A valid code in its tidy form, "" for none, or null when it doesn't fit the country's format. */
export function normalisePostal(country: string | null | undefined, raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return "";
  const p = POSTAL[countryOf(country)];
  if (!p) return /^[A-Za-z0-9 -]{2,12}$/.test(v) ? v.toUpperCase() : null;
  if (!p.re.test(v)) return null;
  return p.format ? p.format(v) : v;
}

/** "United Kingdom" / "Reino Unido" / "Royaume-Uni", from the browser's or Node's own data. */
export function countryName(code: string, locale = "en"): string {
  try {
    return new Intl.DisplayNames([locale, "en"], { type: "region" }).of(countryOf(code)) ?? code;
  } catch {
    return code;
  }
}

/** Every country, named and sorted in the reader's language. */
export function countryOptions(locale = "en"): Array<{ code: string; name: string }> {
  return ALL_COUNTRIES.filter((c) => c !== "AQ" && c !== "BV" && c !== "HM" && c !== "UM")
    .map((code) => ({ code, name: countryName(code, locale) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/** Countries shown at the top of pickers: the US first (our main market), then where 10IS is translated or English is spoken. */
export const FEATURED_COUNTRIES = ["US", "GB", "CA", "AU", "IE", "NZ", "ES", "MX", "AR", "FR", "BE", "DE", "AT", "CH"];

// Time zones are the most reliable hint a browser gives (many people outside the US use an en-US browser).
const TZ_COUNTRY: Record<string, string> = {
  "Europe/London": "GB", "Europe/Belfast": "GB", "Europe/Dublin": "IE", "Europe/Berlin": "DE", "Europe/Busingen": "DE", "Europe/Paris": "FR",
  "Europe/Madrid": "ES", "Atlantic/Canary": "ES", "Africa/Ceuta": "ES", "Europe/Rome": "IT", "Europe/Vienna": "AT", "Europe/Zurich": "CH",
  "Europe/Brussels": "BE", "Europe/Amsterdam": "NL", "Europe/Luxembourg": "LU", "Europe/Lisbon": "PT", "Atlantic/Madeira": "PT",
  "Europe/Stockholm": "SE", "Europe/Oslo": "NO", "Europe/Copenhagen": "DK", "Europe/Helsinki": "FI", "Europe/Warsaw": "PL",
  "Europe/Prague": "CZ", "Europe/Budapest": "HU", "Europe/Athens": "GR", "Europe/Bucharest": "RO", "Europe/Sofia": "BG",
  "Europe/Zagreb": "HR", "Europe/Ljubljana": "SI", "Europe/Bratislava": "SK", "Europe/Tallinn": "EE", "Europe/Riga": "LV",
  "Europe/Vilnius": "LT", "Europe/Malta": "MT", "Asia/Nicosia": "CY", "Europe/Monaco": "MC", "Atlantic/Reykjavik": "IS",
  "Europe/Istanbul": "TR", "Pacific/Auckland": "NZ", "Asia/Tokyo": "JP", "Asia/Seoul": "KR", "Asia/Singapore": "SG",
  "Asia/Hong_Kong": "HK", "Asia/Dubai": "AE", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Africa/Johannesburg": "ZA",
  "America/Mexico_City": "MX", "America/Monterrey": "MX", "America/Cancun": "MX", "America/Tijuana": "MX", "America/Bogota": "CO",
  "America/Lima": "PE", "America/Santiago": "CL", "America/Montevideo": "UY", "America/Sao_Paulo": "BR",
  "America/Toronto": "CA", "America/Vancouver": "CA", "America/Edmonton": "CA", "America/Winnipeg": "CA", "America/Halifax": "CA",
  "America/St_Johns": "CA", "America/Regina": "CA", "America/Montreal": "CA", "America/Moncton": "CA", "America/Whitehorse": "CA",
  "America/Puerto_Rico": "PR",
};

/**
 * Best guess at where a browser is, from its time zone and languages. Only a
 * starting value for a picker the person can change; never stored on its own.
 */
export function guessCountry(languages: readonly string[] = [], timeZone?: string | null): CountryCode {
  if (timeZone) {
    if (TZ_COUNTRY[timeZone]) return TZ_COUNTRY[timeZone];
    if (timeZone.startsWith("Australia/")) return "AU";
    if (timeZone.startsWith("America/Argentina/")) return "AR";
    // Every other America/* zone we don't list is most likely the US (our main market).
    if (/^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana|Kentucky|North_Dakota|Menominee|Juneau|Sitka|Nome|Adak)|Pacific\/Honolulu|US\/)/.test(timeZone)) return "US";
  }
  for (const l of languages) {
    const region = l.split(/[-_]/)[1]?.toUpperCase();
    if (region && ALL.has(region) && region !== "US") return region;
  }
  return DEFAULT_COUNTRY;
}

/** String tension: lbs is what the app stores; kg is what most of the world quotes. */
export const lbsToKg = (lbs: number) => Math.round((lbs / 2.20462) * 2) / 2;
export const milesToKm = (mi: number) => mi * 1.609344;
