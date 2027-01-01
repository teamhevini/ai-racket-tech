/**
 * Plain names for the public pages, for Admin → Visitors. A visit stores only the key, so ids,
 * claim codes and reset links in an address never reach the database.
 */
const PAGES: Array<[RegExp, key: string, label: string]> = [
  [/^\/$/, "home", "Front page"],
  [/^\/(setup|onboarding)$/, "setup", "String setup"],
  [/^\/recommendation\/[^/]+$/, "result", "String setup result"],
  [/^\/rackets$/, "rackets", "Racket list"],
  [/^\/rackets\/compare$/, "compare", "Compare rackets"],
  [/^\/rackets\/[^/]+$/, "racket", "A racket page"],
  [/^\/(stringers|shops)$/, "stringers", "Find a stringer"],
  [/^\/stringers\/all$/, "all-shops", "All shops"],
  [/^\/(stringers\/[^/]+|[^/]+\/stringers)\/[^/]+$/, "city", "Stringers in a city"],
  [/^\/shops\/[^/]+$/, "shop", "A shop’s page"],
  [/^\/strings$/, "strings", "String list"],
  [/^\/strings\/best\/[^/]+$/, "string-guide", "String guides"],
  [/^\/strings\/[^/]+$/, "string", "A string’s page"],
  [/^\/tools\/string-tension$/, "tension-tool", "Tension calculator"],
  [/^\/tools\/restring-frequency$/, "restring-tool", "Restring calculator"],
  [/^\/pricing$/, "pricing", "Prices"],
  [/^\/payment-success$/, "paid", "Payment done"],
  [/^\/signup$/, "signup", "Sign up"],
  [/^\/login$/, "login", "Log in"],
  [/^\/(forgot|reset)-password$/, "password", "Reset password"],
  [/^\/bag(\/[^/]+)?$/, "bag", "My bag"],
  [/^\/bookings$/, "bookings", "My bookings"],
  [/^\/account$/, "account", "Account"],
  [/^\/unsubscribe$/, "unsubscribe", "Email preferences"],
  [/^\/feedback$/, "feedback", "Feedback"],
  [/^\/courts$/, "courts", "Court booking"],
  [/^\/business$/, "business", "For business"],
  [/^\/how-we-rank$/, "how-we-rank", "How we rank"],
  [/^\/brands\/[^/]+$/, "brand", "A brand’s page"],
  [/^\/shop(\/[^/]+)?$/, "shop-console", "Shop console"],
  [/^\/brand(\/new)?$/, "brand-portal", "Brand portal"],
  [/^\/r\/[^/]+$/, "claim", "Racket tag link"],
  [/^\/about$/, "about", "About"],
  [/^\/contact$/, "contact", "Contact"],
  [/^\/privacy$/, "privacy", "Privacy"],
  [/^\/terms$/, "terms", "Terms"],
];

const LABEL = new Map(PAGES.map(([, key, label]) => [key, label]));

/** The page an address belongs to. Null for Admin, which is never counted. */
export function pageKey(path: string): string | null {
  const p = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (/^\/admin(\/|$)/.test(p)) return null;
  return PAGES.find(([re]) => re.test(p))?.[1] ?? "not-found";
}

export const pageLabel = (key: string) => LABEL.get(key) ?? "Page that doesn’t exist";
