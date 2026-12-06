import type { Request } from "express";
import { DEFAULT_LOCALE, isLocale, pickLocale, type Locale } from "@shared/locales";

/**
 * The language of one request: the `lang` cookie the app sets when someone picks
 * a language, then the signed-in person's saved choice, then the browser's
 * Accept-Language. Only used for the handful of messages the server writes
 * itself; the app translates everything else in the browser.
 */
export function localeOf(req: Request): Locale {
  const cookie = /(?:^|;\s*)lang=([a-z]{2})/.exec(req.headers.cookie ?? "")?.[1];
  if (isLocale(cookie)) return cookie;
  const saved = req.user?.locale;
  if (isLocale(saved)) return saved;
  return pickLocale(req.headers["accept-language"] ?? DEFAULT_LOCALE);
}

type Dict = Record<string, string>;

const en = {
  placeNotFound: "We couldn't find that place in {country}. Try a town or city name.",
  placeNotFoundUS: "We couldn't find that place. Try a 5-digit US ZIP code or “City, ST”.",
  postcodeNeedsTown: "We can't place {postcode} on its own yet. Type your town after it, like “{postcode}, your town”.",
  searchNotFound: "We couldn't find “{q}” in {country}. Try a town or city name.",
  searchNotFoundUS: "We couldn't find “{q}”. Try a 5-digit ZIP code or “City, ST”.",
  needPlace: "Share your location or type a postcode or town.",
  needPlaceUS: "Share your location or type a ZIP code or city.",
  enterPlace: "Enter a postcode or a town",
  noHome: "You haven't saved a home area yet.",
  homeUnplaceable: "We couldn't place your home area. Update it in Account.",
  badLocation: "That location doesn't look right.",
  searchOff: "Stringer search isn't configured yet.",
  searchDown: "Stringer search is unavailable right now.",
  postcodeFormat: "That doesn't look like a postcode in {country} (for example {example}).",
  zipFormat: "Use a 5-digit ZIP code",
  needTown: "Add your town or city so players nearby can find you.",
  townNotFound: "We couldn't find {town} in {country}. Check the spelling, or try the nearest larger town.",
  yourLocation: "your location",
} satisfies Dict;

type Key = keyof typeof en;

const es: Record<Key, string> = {
  placeNotFound: "No encontramos ese lugar en {country}. Prueba con el nombre de una ciudad o pueblo.",
  placeNotFoundUS: "No encontramos ese lugar. Prueba con un código ZIP de 5 dígitos o “Ciudad, ST”.",
  postcodeNeedsTown: "Aún no podemos ubicar {postcode} solo. Escribe tu ciudad después, como “{postcode}, tu ciudad”.",
  searchNotFound: "No encontramos “{q}” en {country}. Prueba con el nombre de una ciudad o pueblo.",
  searchNotFoundUS: "No encontramos “{q}”. Prueba con un código ZIP de 5 dígitos o “Ciudad, ST”.",
  needPlace: "Comparte tu ubicación o escribe un código postal o una ciudad.",
  needPlaceUS: "Comparte tu ubicación o escribe un código ZIP o una ciudad.",
  enterPlace: "Escribe un código postal o una ciudad",
  noHome: "Aún no has guardado tu zona.",
  homeUnplaceable: "No pudimos ubicar tu zona. Actualízala en Cuenta.",
  badLocation: "Esa ubicación no parece correcta.",
  searchOff: "La búsqueda de encordadores aún no está configurada.",
  searchDown: "La búsqueda de encordadores no está disponible ahora mismo.",
  postcodeFormat: "Eso no parece un código postal de {country} (por ejemplo, {example}).",
  zipFormat: "Usa un código ZIP de 5 dígitos",
  needTown: "Añade tu ciudad para que los jugadores cercanos te encuentren.",
  townNotFound: "No encontramos {town} en {country}. Revisa cómo está escrito o prueba con la ciudad grande más cercana.",
  yourLocation: "tu ubicación",
};

const fr: Record<Key, string> = {
  placeNotFound: "Nous n'avons pas trouvé ce lieu en {country}. Essayez le nom d'une ville.",
  placeNotFoundUS: "Nous n'avons pas trouvé ce lieu. Essayez un code ZIP américain à 5 chiffres ou « Ville, ST ».",
  postcodeNeedsTown: "Nous ne pouvons pas encore situer {postcode} seul. Ajoutez votre ville après, comme « {postcode}, votre ville ».",
  searchNotFound: "Nous n'avons pas trouvé « {q} » en {country}. Essayez le nom d'une ville.",
  searchNotFoundUS: "Nous n'avons pas trouvé « {q} ». Essayez un code ZIP à 5 chiffres ou « Ville, ST ».",
  needPlace: "Partagez votre position ou saisissez un code postal ou une ville.",
  needPlaceUS: "Partagez votre position ou saisissez un code ZIP ou une ville.",
  enterPlace: "Saisissez un code postal ou une ville",
  noHome: "Vous n'avez pas encore enregistré votre secteur.",
  homeUnplaceable: "Nous n'avons pas pu situer votre secteur. Mettez-le à jour dans Compte.",
  badLocation: "Cette position ne semble pas correcte.",
  searchOff: "La recherche de cordeurs n'est pas encore configurée.",
  searchDown: "La recherche de cordeurs est indisponible pour le moment.",
  postcodeFormat: "Ce n'est pas un code postal valide en {country} (par exemple {example}).",
  zipFormat: "Utilisez un code ZIP à 5 chiffres",
  needTown: "Indiquez votre ville pour que les joueurs proches vous trouvent.",
  townNotFound: "Nous n'avons pas trouvé {town} en {country}. Vérifiez l'orthographe ou essayez la grande ville la plus proche.",
  yourLocation: "votre position",
};

const de: Record<Key, string> = {
  placeNotFound: "Diesen Ort konnten wir in {country} nicht finden. Versuche es mit einem Orts- oder Stadtnamen.",
  placeNotFoundUS: "Diesen Ort konnten wir nicht finden. Versuche eine 5-stellige US-ZIP oder „Stadt, ST“.",
  postcodeNeedsTown: "{postcode} allein können wir noch nicht zuordnen. Schreib deinen Ort dahinter, z. B. „{postcode}, dein Ort“.",
  searchNotFound: "„{q}“ konnten wir in {country} nicht finden. Versuche es mit einem Orts- oder Stadtnamen.",
  searchNotFoundUS: "„{q}“ konnten wir nicht finden. Versuche eine 5-stellige ZIP oder „Stadt, ST“.",
  needPlace: "Teile deinen Standort oder gib eine Postleitzahl oder einen Ort ein.",
  needPlaceUS: "Teile deinen Standort oder gib eine ZIP oder einen Ort ein.",
  enterPlace: "Gib eine Postleitzahl oder einen Ort ein",
  noHome: "Du hast noch keine Heimatregion gespeichert.",
  homeUnplaceable: "Wir konnten deine Heimatregion nicht zuordnen. Aktualisiere sie unter Konto.",
  badLocation: "Dieser Standort sieht nicht richtig aus.",
  searchOff: "Die Bespanner-Suche ist noch nicht eingerichtet.",
  searchDown: "Die Bespanner-Suche ist gerade nicht verfügbar.",
  postcodeFormat: "Das sieht nicht nach einer Postleitzahl in {country} aus (zum Beispiel {example}).",
  zipFormat: "Gib eine 5-stellige ZIP ein",
  needTown: "Gib deinen Ort an, damit Spieler in der Nähe dich finden.",
  townNotFound: "{town} konnten wir in {country} nicht finden. Prüfe die Schreibweise oder versuche die nächste größere Stadt.",
  yourLocation: "deinem Standort",
};

const DICTS: Record<Locale, Record<Key, string>> = { en, es, fr, de };

export function t(locale: Locale, key: Key, vars: Record<string, string | number> = {}): string {
  const s = DICTS[locale]?.[key] ?? en[key];
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

/** What to search Google for, in the country's own language (local listings use local words). */
export function stringingQuery(country: string): string {
  const c = country.toUpperCase();
  if (["DE", "AT", "CH", "LI"].includes(c)) return "Tennisschläger bespannen";
  if (["FR", "BE", "LU", "MC"].includes(c)) return "cordage raquette tennis";
  if (["ES", "MX", "AR", "CO", "CL", "PE", "UY", "EC", "VE", "CR", "PA", "DO", "GT", "BO", "PY"].includes(c)) return "encordado raquetas tenis";
  if (["IT", "SM"].includes(c)) return "incordatura racchette tennis";
  if (c === "NL") return "tennisracket bespannen";
  if (["PT", "BR"].includes(c)) return "encordoamento raquete tenis";
  return "tennis racket stringing";
}
