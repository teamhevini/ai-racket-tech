import { describe, expect, it } from "vitest";
import {
  bookingUpdateEmail,
  memberCodeEmail,
  passwordResetEmail,
  pickupReminderEmail,
  reminderEmail,
  stringerWeekly,
  welcomeCodeEmail,
} from "../server/email/templates";
import { STRINGS, localeForCountry, money } from "../server/email/strings";
import type { RacketHealth } from "../server/email/context";

const base = { firstName: "Lena", appUrl: "https://10is.app", postalAddress: "1 Test St, Portland, OR" };
const racket: RacketHealth = {
  id: 1,
  name: "Match racket",
  detail: "Babolat Pure Aero · RPM Blast 17",
  status: "overdue",
  daysLeft: -4,
  freshness: 0,
  label: "4 days overdue",
  remindersOn: true,
  strungAt: null,
};
const booking = { status: "ready" as const, racketLabel: "Pure Aero", shopName: "Saitenwerk", walkIn: false };

describe("emails in the recipient's language", () => {
  it("writes a booking email and a reminder in German for locale 'de'", () => {
    const b = bookingUpdateEmail({ ...base, locale: "de" }, booking);
    expect(b.subject).toBe("Abholbereit · Pure Aero");
    expect(b.html).toContain('<html lang="de"');
    expect(b.html).toContain("Dein Schläger ist fertig.");
    expect(b.html).toContain("E-Mail-Einstellungen");
    expect(b.text).toContain("Dein 10IS-Team");

    const r = reminderEmail({ ...base, locale: "de", unsubscribe: { url: "https://10is.app/unsubscribe?token=t&c=reminders", list: "reminders" }, due: [racket] });
    expect(r.subject).toBe("Zeit für eine neue Bespannung: Match racket");
    expect(r.html).toContain("Seit 4 Tagen überfällig");
    expect(r.html).not.toContain("4 days overdue");
    expect(r.html).toContain("Erinnerungsmails ausschalten");
  });

  it("keeps English when the locale is null or missing, word for word as before", () => {
    for (const locale of [null, undefined]) {
      const b = bookingUpdateEmail({ ...base, locale }, booking);
      expect(b.subject).toBe("Ready for pickup · Pure Aero");
      expect(b.html).toContain('<html lang="en"');
      expect(b.html).toContain("Your racket is ready.");
      expect(b.text).toContain("Email settings: https://10is.app/account?tab=notifications");

      const r = reminderEmail({ ...base, locale, due: [racket] });
      expect(r.subject).toBe("Time to restring Match racket");
      expect(r.html).toContain("4 days overdue");
    }
    const two = reminderEmail({ ...base, due: [racket, { ...racket, id: 2, name: "Backup" }] });
    expect(two.subject).toBe("2 rackets are due a restring");
  });

  it("keeps the postal address and the unsubscribe link in every language", () => {
    const unsub = { url: "https://10is.app/unsubscribe?token=abc&c=reminders", list: "reminders" as const };
    for (const locale of ["en", "es", "fr", "de"]) {
      const r = reminderEmail({ ...base, locale, unsubscribe: unsub, due: [racket] });
      expect(r.html).toContain(base.postalAddress);
      expect(r.html).toContain(unsub.url.replace(/&/g, "&amp;"));
      expect(r.text).toContain(unsub.url);
    }
  });

  it("translates pickup and password emails, and leaves the hevini.com code emails in English", () => {
    expect(pickupReminderEmail({ ...base, locale: "fr" }, { racketLabel: "Pure Aero", shopName: "Cordage Lyon", days: 3, where: "" }).subject).toBe("Votre Pure Aero vous attend chez Cordage Lyon");
    expect(passwordResetEmail({ firstName: null, link: "https://x", hasPassword: true, locale: "es" }).subject).toBe("Restablece tu contraseña de 10IS");
    expect(passwordResetEmail({ firstName: null, link: "https://x", hasPassword: true }).subject).toBe("Reset your 10IS password");
    const code = { code: "10IS-ABC", href: "https://hevini.com" };
    expect(welcomeCodeEmail({ ...base, locale: "de", code }).html).toContain('<html lang="en"');
    expect(memberCodeEmail({ ...base, locale: "de", plan: "Pro", member: code, renewal: false }).subject).toMatch(/^Your Hevini member code/);
  });

  it("shows a shop's money in its own currency", () => {
    expect(money(24500)).toBe("$245");
    expect(money(24550, { currency: "EUR", locale: "de", country: "DE" })).toMatch(/245,50\s€/);
    const week = { newBookings: 1, finished: 1, revenueCents: 24500, waiting: 0, inQueue: 0, customersDue: 0, walkIns: 1, allTimeBookings: 1 };
    const e = stringerWeekly({
      ...base,
      locale: "de",
      tag: "x",
      weekKey: "2026-12-03",
      shop: { name: "Saitenwerk", slug: "saitenwerk", plan: "pro", currency: "EUR", country: "DE" },
      week,
      own: { rackets: [], due: [] },
      member: null,
      heviniOpen: false,
    });
    expect(e.html).toMatch(/245\s€/);
    expect(e.subject).toBe("Saitenwerk: 1 Auftrag diese Woche fertig");
  });

  it("has every string in every language, and guesses a walk-in's language from the shop's country", () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? keys(v).map((x) => `${k}.${x}`) : [k]));
    const en = keys(STRINGS.en).sort();
    for (const l of ["es", "fr", "de"] as const) expect(keys(STRINGS[l]).sort()).toEqual(en);
    for (const l of ["es", "fr", "de"] as const) expect(STRINGS[l].weekly.tips).toHaveLength(STRINGS.en.weekly.tips.length);
    expect(localeForCountry("AT")).toBe("de");
    expect(localeForCountry("MX")).toBe("es");
    expect(localeForCountry(null)).toBe("en");
  });
});
