import { ALL_COUNTRIES } from "@shared/countries";
import { cleanSignupSource } from "@shared/signup-source";

/** Works out who a visit looks like: a bot or a person, which device, which country, and where they came from. */

export type SourceType = "direct" | "search" | "social" | "site" | "link";
export interface Source {
  type: SourceType;
  label: string;
  detail: string | null;
}
export const DIRECT: Source = { type: "direct", label: "Typed in or unknown", detail: null };

// "CUBOT" is a phone brand.
const BOT = /(?<!cu)bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|phantom|selenium|puppeteer|playwright|scrap|prerender|facebookexternalhit|embedly|python|curl|wget|axios|go-http|okhttp|java\//i;

export function isBot(ua: string, h: { webdriver?: boolean; acceptLanguage?: string }): boolean {
  return !!h.webdriver || !/^Mozilla\//.test(ua) || BOT.test(ua) || !h.acceptLanguage;
}

/** iPads say they are Macs; a Mac has no touch screen. */
export function deviceOf(ua: string, touch: boolean): "phone" | "tablet" | "computer" {
  if (/iPad|Tablet|Silk\//.test(ua) || (/Macintosh/.test(ua) && touch)) return "tablet";
  if (/iPhone|iPod|Windows Phone/.test(ua)) return "phone";
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? "phone" : "tablet";
  return "computer";
}

// Order matters: most browsers also claim to be Chrome and Safari.
const BROWSERS: Array<[RegExp, string]> = [
  [/Instagram/, "Instagram app"],
  [/FBAN|FBAV|FB_IAB/, "Facebook app"],
  [/TikTok|musical_ly|BytedanceWebview/i, "TikTok app"],
  [/GSA\//, "Google app"],
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/SamsungBrowser/, "Samsung Internet"],
  [/OPR\/|Opera|OPiOS/, "Opera"],
  [/DuckDuckGo|Ddg\//, "DuckDuckGo"],
  [/Firefox|FxiOS/, "Firefox"],
  [/Chrome|CriOS|Chromium/, "Chrome"],
  [/Safari|AppleWebKit/, "Safari"],
];
export const browserOf = (ua: string) => BROWSERS.find(([re]) => re.test(ua))?.[1] ?? "Other";

const canonical = (tz: string): string | null => {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: tz }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};
let zones: Map<string, string> | null = null;
function zoneMap() {
  if (zones) return zones;
  zones = new Map();
  for (const c of ALL_COUNTRIES) {
    const l = new Intl.Locale("und", { region: c }) as Intl.Locale & { getTimeZones?: () => string[] | undefined; timeZones?: string[] };
    for (const z of l.getTimeZones?.() ?? l.timeZones ?? []) {
      const k = canonical(z);
      if (k && !zones.has(k)) zones.set(k, c);
    }
  }
  return zones;
}
/** Country from the browser's time zone. Null when it doesn't say (e.g. "UTC"). */
export function countryOfZone(tz: string | undefined): string | null {
  const k = tz && canonical(tz);
  return (k && zoneMap().get(k)) || null;
}

// Google's and Yahoo's own search pages only: a link opened from Gmail or Yahoo Mail is not a search.
const SEARCH: Array<[RegExp, string]> = [
  [/^google\.([a-z]{2,3})(\.[a-z]{2})?$|googlequicksearchbox$/, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/^(([a-z]{2}\.)?search\.)?yahoo\.(com|co\.jp)$/, "Yahoo"],
  [/(^|\.)ecosia\.org$/, "Ecosia"],
  [/(^|\.)search\.brave\.com$/, "Brave Search"],
  [/(^|\.)baidu\.com$/, "Baidu"],
  [/^yandex\.(com|ru|kz|by|com\.tr)$/, "Yandex"],
];
const SOCIAL: Array<[RegExp, string]> = [
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, "Facebook"],
  [/(^|\.)threads\.(net|com)$/, "Threads"],
  [/(^|\.)(reddit\.com|redd\.it)$|com\.reddit/, "Reddit"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, "X"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "LinkedIn"],
  [/(^|\.)pinterest\.[a-z.]+$/, "Pinterest"],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, "WhatsApp"],
  [/(^|\.)(discord\.com|discordapp\.com)$/, "Discord"],
];
/** Coming back from paying, or from signing in, is not a new place someone came from. */
const PASS_THROUGH = /(^|\.)stripe\.com$|^accounts\.google\./;

const hostOf = (url: string | undefined) => {
  try {
    return url ? new URL(url).hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    return null;
  }
};

export function sourceOf(x: { referrer?: string; utm?: unknown; ua: string; ownHost: string }): Source {
  const utm = cleanSignupSource(x.utm);
  if (utm) {
    const from = [utm.source, utm.medium].filter(Boolean).join(" · ");
    return { type: "link", label: utm.campaign ?? utm.source ?? utm.medium!, detail: utm.campaign && from ? from : utm.source ? utm.medium : null };
  }
  const host = hostOf(x.referrer);
  if (host && host !== x.ownHost.toLowerCase().split(":")[0].replace(/^www\./, "") && !PASS_THROUGH.test(host)) {
    const s = SEARCH.find(([re]) => re.test(host));
    if (s) return { type: "search", label: s[1], detail: null };
    const so = SOCIAL.find(([re]) => re.test(host));
    if (so) return { type: "social", label: so[1], detail: null };
    return { type: "site", label: host.slice(0, 100), detail: null };
  }
  // These apps open links in their own browser and often don't say where the link was.
  const app = { "Instagram app": "Instagram", "Facebook app": "Facebook", "TikTok app": "TikTok" }[browserOf(x.ua)];
  return app ? { type: "social", label: app, detail: null } : DIRECT;
}
