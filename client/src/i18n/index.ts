import i18n, { type BackendModule } from "i18next";
import { initReactI18next } from "react-i18next";
import { DEFAULT_LOCALE, isLocale, pickLocale, type Locale } from "@shared/locales";

/**
 * Translations: react-i18next, one JSON file per language and area
 * (client/src/i18n/locales/<lang>/<area>.json). English is bundled so the first
 * paint never waits; another language loads as one small chunk before the app
 * renders, so nobody sees English flash and then switch.
 *
 * A key missing from a translation falls back to English, so a half-translated
 * page still works. Keep the English files the source of truth.
 */

const english = import.meta.glob<{ default: Record<string, unknown> }>("./locales/en/*.json", { eager: true });
const others = import.meta.glob<{ default: Record<string, unknown> }>(["./locales/*/*.json", "!./locales/en/*.json"]);

const nsOf = (file: string) => file.split("/").pop()!.replace(/\.json$/, "");
export const NAMESPACES = Object.keys(english).map(nsOf);

const lazyBackend: BackendModule = {
  type: "backend",
  init() {},
  read(lng, ns, cb) {
    const load = others[`./locales/${lng}/${ns}.json`];
    if (!load) return cb(null, {});
    load()
      .then((m) => cb(null, m.default))
      .catch((err) => cb(err, null));
  },
};

const STORE = "10is-lang";

/** ?lang= in the link, then what they picked before on this device, then the browser. */
export function detectLocale(): Locale {
  try {
    const q = new URLSearchParams(window.location.search).get("lang");
    if (isLocale(q)) return q;
    const saved = localStorage.getItem(STORE);
    if (isLocale(saved)) return saved;
  } catch {
    /* private mode */
  }
  return pickLocale(typeof navigator !== "undefined" ? navigator.languages : []);
}

/** The server reads this cookie for the few messages it writes itself. Only an explicit pick is stored on the device. */
function remember(lng: Locale, picked: boolean) {
  if (picked) {
    try {
      localStorage.setItem(STORE, lng);
    } catch {
      /* private mode */
    }
  }
  document.cookie = `lang=${lng}; Path=/; Max-Age=31536000; SameSite=Lax`;
  document.documentElement.lang = lng;
}

export async function initI18n(): Promise<void> {
  const lng = detectLocale();
  await i18n
    .use(lazyBackend)
    .use(initReactI18next)
    .init({
      lng,
      fallbackLng: DEFAULT_LOCALE,
      supportedLngs: ["en", "es", "fr", "de"],
      ns: NAMESPACES,
      defaultNS: "common",
      resources: Object.fromEntries([["en", Object.fromEntries(Object.entries(english).map(([f, m]) => [nsOf(f), m.default]))]]),
      partialBundledLanguages: true,
      interpolation: { escapeValue: false }, // React escapes already
      returnNull: false,
      react: { useSuspense: false },
    });
  remember(lng, false);
}

/** Switch language now, on this device and (when signed in) on the account, so emails can follow. */
export async function setLocale(lng: Locale, opts: { signedIn?: boolean } = {}) {
  await i18n.changeLanguage(lng);
  remember(lng, true);
  if (opts.signedIn) {
    fetch("/api/account/preferences", { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ locale: lng }) }).catch(() => {});
  }
}

export const currentLocale = (): Locale => (isLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE);

export default i18n;
