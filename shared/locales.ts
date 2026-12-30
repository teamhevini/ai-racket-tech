/**
 * Languages 10IS speaks. English is the source; the others are translations of it.
 * Spanish comes first because it also serves the US (our main market) as well as
 * Spain and Latin America; French and German cover France, Belgium, Switzerland,
 * Germany and Austria.
 */
export const LOCALES = ["en", "es", "fr", "de"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** Each language in its own words, for the picker. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", es: "Español", fr: "Français", de: "Deutsch" };

/** BCP 47 tag used for number, date and currency formatting when the country is known. */
export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

/** First supported language in a list like navigator.languages or Accept-Language ("de-CH,de;q=0.9,en;q=0.8"). */
export function pickLocale(prefs: readonly string[] | string | null | undefined): Locale {
  const list = typeof prefs === "string" ? prefs.split(",").map((p) => p.split(";")[0].trim()) : prefs ?? [];
  for (const p of list) {
    const base = p.toLowerCase().split(/[-_]/)[0];
    if (isLocale(base)) return base;
  }
  return DEFAULT_LOCALE;
}

/** Format tag for Intl: the language with the person's country, so "fr" + "CH" formats like Switzerland. */
export const intlTag = (locale: string, country?: string | null) => (country ? `${locale}-${country.toUpperCase()}` : locale);
