import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { BUSINESS_FAQ_ITEMS } from "../shared/business-faq";
import type { CityFaqId } from "../shared/city-faq";

/**
 * Every translated namespace has the same keys and placeholders as English, so no page shows a
 * raw key or a "{{count}}". The two FAQs keep their English in shared/ (the server's structured
 * data uses it), so their translations are checked against the shared ids instead.
 */
const dir = path.join(__dirname, "../client/src/i18n/locales");
const LANGS = ["es", "fr", "de"];
const read = (l: string, ns: string) => JSON.parse(fs.readFileSync(path.join(dir, l, `${ns}.json`), "utf8"));
const flat = (o: Record<string, unknown>, p = ""): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = p ? `${p}.${k}` : k;
    return typeof v === "string" ? { ...acc, [key]: v } : { ...acc, ...flat(v as Record<string, unknown>, key) };
  }, {});
// Plural forms differ by language (French has _many), so compare the base key.
const base = (k: string) => k.replace(/_(zero|one|two|few|many|other)$/, "");
const vars = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(",");
const FAQ_ONLY = /^(faq\.|biz\.faqItems\.)/;
// English lowercases the tension label mid-sentence ({{lower}}); German keeps nouns capitalised ({{label}}). The code passes both.
const OWN_VARS = new Set(["console:walkIn.lower", "console:walkIn.raise"]);

describe("translations", () => {
  const namespaces = fs.readdirSync(path.join(dir, "en")).map((f) => f.replace(/\.json$/, ""));

  for (const ns of namespaces) {
    it(`${ns}: every language has the English keys and placeholders`, () => {
      const en = flat(read("en", ns));
      const enBase = new Set(Object.keys(en).map(base));
      for (const l of LANGS) {
        const tr = flat(read(l, ns));
        const trBase = new Set(Object.keys(tr).map(base));
        expect([...enBase].filter((k) => !trBase.has(k)), `${l}/${ns} missing`).toEqual([]);
        expect([...trBase].filter((k) => !enBase.has(k) && !FAQ_ONLY.test(k)), `${l}/${ns} extra`).toEqual([]);
        for (const [k, v] of Object.entries(en)) if (k in tr && !OWN_VARS.has(`${ns}:${k}`)) expect(vars(tr[k]), `${l}/${ns}:${k}`).toBe(vars(v));
      }
    });
  }

  it("the business and city FAQs are translated question for question", () => {
    const cityIds: CityFaqId[] = ["priceQ", "priceA_single", "priceA_range", "fastQ", "fastA_nextDay", "fastA_days", "bookQ", "bookA", "payQ", "payA"];
    for (const l of LANGS) {
      const biz = Object.keys(read(l, "pricing").biz.faqItems);
      for (const { id } of BUSINESS_FAQ_ITEMS) expect(biz, `${l} business FAQ`).toContain(id);
      const city = new Set(Object.keys(read(l, "city").faq).map(base));
      for (const id of cityIds) expect([...city], `${l} city FAQ`).toContain(id);
    }
  });
});
