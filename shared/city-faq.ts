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

export function cityFaq(city: string, f: CityFacts): Array<{ q: string; a: string }> {
  const usdShort = (c: number) => priceShort(c, f.currency ?? "USD");
  return [
    ...(f.minLabourCents != null
      ? [
          {
            q: `How much does tennis racket stringing cost in ${city}?`,
            a:
              f.minLabourCents === f.maxLabourCents
                ? `On 10IS, labour near ${city} is ${usdShort(f.minLabourCents)} per racket, plus the string you choose.`
                : `On 10IS, labour at shops near ${city} runs from ${usdShort(f.minLabourCents)} to ${usdShort(f.maxLabourCents!)} per racket, plus the string you choose.`,
          },
        ]
      : []),
    ...(f.fastestHours != null
      ? [{ q: `How fast can I get a racket restrung in ${city}?`, a: `The quickest 10IS shop near ${city} quotes ${turnaroundWords(f.fastestHours)} turnaround. You see live status in the app until it's ready to collect.` }]
      : []),
    { q: `How do I book a stringer in ${city}?`, a: "Pick a shop, choose a drop-off day and your string and tension. Shops on 10IS confirm in the app and tell you when it's ready." },
    { q: "Can a shop pay to be listed first?", a: "No. Shops are listed nearest first. A shop's plan never changes its position." },
  ];
}
