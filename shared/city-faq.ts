/**
 * The questions on a city page. Shared so the visible FAQ and the FAQPage
 * structured data are word-for-word the same (Google requires that), and built
 * only from the shops' own prices and turnaround.
 */
export interface CityFacts {
  shops: number;
  booking: number;
  minLabourCents: number | null;
  maxLabourCents: number | null;
  fastestHours: number | null;
  /** Currency of the prices above. Missing = USD (every US city page). */
  currency?: string;
}

export const usdShort = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

/** "$20" in the US (unchanged), "£15" / "€18,50" elsewhere. Amounts are in hundredths of the currency. */
export function priceShort(c: number, currency = "USD", locale = "en"): string {
  if (currency === "USD" && locale === "en") return usdShort(c);
  try {
    const digits = c % 100 ? 2 : 0;
    return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(c / 100);
  } catch {
    return `${(c / 100).toFixed(c % 100 ? 2 : 0)} ${currency}`;
  }
}
export const turnaroundWords = (h: number) => (h <= 24 ? "next-day" : `${Math.round(h / 24)}-day`);

/** The id of each FAQ line: the translation key under `faq.` in client/src/i18n/locales/<lang>/city.json. */
export type CityFaqId = "priceQ" | "priceA_single" | "priceA_range" | "fastQ" | "fastA_nextDay" | "fastA_days" | "bookQ" | "bookA" | "payQ" | "payA";

export interface CityFaqOptions {
  /** Language for prices. Default English (the server's SEO pages and structured data). */
  locale?: string;
  /**
   * Translate one line. Gets the id, the finished English line and the values in it
   * (`count` for day counts). Default: the English line, so server callers are unaffected.
   */
  translate?: (id: CityFaqId, english: string, vars: Record<string, string | number>) => string;
}

export function cityFaq(city: string, f: CityFacts, opts: CityFaqOptions = {}): Array<{ q: string; a: string }> {
  const money = (c: number) => priceShort(c, f.currency ?? "USD", opts.locale ?? "en");
  const tr = opts.translate ?? ((_id: CityFaqId, english: string) => english);
  const line = (id: CityFaqId, english: string, vars: Record<string, string | number> = {}) => tr(id, english, { city, ...vars });
  const days = f.fastestHours != null ? Math.round(f.fastestHours / 24) : 0;
  return [
    ...(f.minLabourCents != null
      ? [
          {
            q: line("priceQ", `How much does tennis racket stringing cost in ${city}?`),
            a:
              f.minLabourCents === f.maxLabourCents
                ? line("priceA_single", `On 10IS, labour near ${city} is ${money(f.minLabourCents)} per racket, plus the string you choose.`, { price: money(f.minLabourCents) })
                : line("priceA_range", `On 10IS, labour at shops near ${city} runs from ${money(f.minLabourCents)} to ${money(f.maxLabourCents!)} per racket, plus the string you choose.`, {
                    min: money(f.minLabourCents),
                    max: money(f.maxLabourCents!),
                  }),
          },
        ]
      : []),
    ...(f.fastestHours != null
      ? [
          {
            q: line("fastQ", `How fast can I get a racket restrung in ${city}?`),
            a:
              f.fastestHours <= 24
                ? line("fastA_nextDay", `The quickest 10IS shop near ${city} quotes ${turnaroundWords(f.fastestHours)} turnaround. You see live status in the app until it's ready to collect.`)
                : line("fastA_days", `The quickest 10IS shop near ${city} quotes ${turnaroundWords(f.fastestHours)} turnaround. You see live status in the app until it's ready to collect.`, { count: days }),
          },
        ]
      : []),
    { q: line("bookQ", `How do I book a stringer in ${city}?`), a: line("bookA", "Pick a shop, choose a drop-off day and your string and tension. Shops on 10IS confirm in the app and tell you when it's ready.") },
    { q: line("payQ", "Can a shop pay to be listed first?"), a: line("payA", "No. Shops are listed nearest first. A shop's plan never changes its position.") },
  ];
}
