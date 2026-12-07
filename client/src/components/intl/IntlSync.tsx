import * as React from "react";
import { useTranslation } from "react-i18next";
import { isLocale } from "@shared/locales";
import { tensionUnitFor } from "@shared/countries";
import { setLocale } from "@/i18n";
import { useMe } from "@/hooks/use-me";
import { useCountry } from "@/hooks/use-country";
import { setTensionUnit } from "@/lib/intl";

/**
 * Keeps language and units in step with the account:
 * - a signed-in person who picked a language on another device gets it here too
 *   (unless they picked one on this device);
 * - an account with no language saved learns the one this device uses, so emails can follow later;
 * - tension shows in kilograms too where stringers quote kilograms.
 */
export function IntlSync() {
  const { me, signedIn } = useMe();
  const { country } = useCountry();
  const { i18n } = useTranslation();
  const synced = React.useRef(false);

  React.useEffect(() => {
    if (!signedIn || synced.current) return;
    synced.current = true;
    let chosenHere = false;
    try {
      chosenHere = !!localStorage.getItem("10is-lang");
    } catch {
      /* private mode */
    }
    if (isLocale(me.locale) && me.locale !== i18n.language && !chosenHere) setLocale(me.locale);
    else if (!me.locale && isLocale(i18n.language) && i18n.language !== "en") setLocale(i18n.language, { signedIn: true });
  }, [signedIn, me.locale, i18n]);

  // Re-render-safe: tensionLabel reads this module value; a country change re-renders the pages that use it.
  setTensionUnit(tensionUnitFor(country));
  return null;
}
