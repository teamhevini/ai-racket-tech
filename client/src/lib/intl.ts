import { useTranslation } from "react-i18next";
import { distanceUnitFor, lbsToKg, milesToKm, tensionUnitFor, type DistanceUnit } from "@shared/countries";
import { intlTag } from "@shared/locales";
import { currentLocale } from "@/i18n";
import { useCountry } from "@/hooks/use-country";

/**
 * Money, distance and tension in the reader's language and country. Amounts are
 * always stored in hundredths of the currency (cents, pence, céntimos).
 */

export function formatMoney(cents: number | null | undefined, currency = "USD", locale = currentLocale(), country?: string | null): string {
  if (cents == null) return "—";
  const digits = cents % 100 ? 2 : 0;
  try {
    return new Intl.NumberFormat(intlTag(locale, country), { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(digits)} ${currency}`;
  }
}

/** "4.2 mi" in the US and UK, "6.8 km" elsewhere. Distances arrive from the API in miles. */
export function formatDistance(miles: number | null | undefined, unit: DistanceUnit, locale = currentLocale()): string | null {
  if (miles == null) return null;
  const v = unit === "km" ? milesToKm(miles) : miles;
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: v < 10 ? 1 : 0 }).format(v);
  return `${n} ${unit}`;
}

/** A radius for buttons: 30 mi → "50 km", rounded to something people say. */
export function radiusLabel(miles: number, unit: DistanceUnit): string {
  return unit === "km" ? `${Math.round(milesToKm(miles) / 5) * 5} km` : `${miles} mi`;
}

let tensionUnit: "lbs" | "kg" = "lbs";
/** Set once from the person's country; tensionLabel (lib/format) reads it. */
export const setTensionUnit = (u: "lbs" | "kg") => (tensionUnit = u);
export const getTensionUnit = () => tensionUnit;
export const kgOf = (lbs: number) => new Intl.NumberFormat(currentLocale()).format(lbsToKg(lbs));

/** Everything a component needs, bound to the current language and country. */
export function useFormat() {
  const { i18n } = useTranslation();
  const { country } = useCountry();
  const locale = (i18n.language || "en") as ReturnType<typeof currentLocale>;
  const unit = distanceUnitFor(country);
  return {
    country,
    locale,
    unit,
    tensionUnit: tensionUnitFor(country),
    money: (cents: number | null | undefined, currency = "USD") => formatMoney(cents, currency, locale, country),
    distance: (miles: number | null | undefined, u: DistanceUnit = unit) => formatDistance(miles, u, locale),
    radius: (miles: number, u: DistanceUnit = unit) => radiusLabel(miles, u),
  };
}
