import * as L from "./layout";
import type { RacketHealth, PlayerFacts, ShopWeek } from "./context";
import { emailConfig } from "./config";
import { HEVINI_PERK } from "@shared/perk";
import { emailLocale, money, racketLabel, tr, usd, type EmailStrings, type Locale } from "./strings";

/**
 * Every 10IS email, in one file, so the voice stays the same:
 * a tennis friend who strings rackets, not a software company.
 *
 * The words themselves live in strings.ts, one table per language. Each email
 * is built once into both HTML and plain text, so the two never drift apart.
 */

export interface Rendered {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

export interface Common {
  firstName: string | null;
  appUrl: string;
  postalAddress?: string;
  /** Where "Unsubscribe" goes; omitted on transactional emails. */
  unsubscribe?: { url: string; list: "marketing" | "reminders" };
  /** The reader's language (users.locale). Missing or null = English. */
  locale?: Locale | string | null;
}

class Doc {
  /** One list of blocks per white card. */
  private cards: string[][] = [[]];
  private bye = "";
  text: string[] = [];
  readonly locale: Locale;
  readonly s: EmailStrings;
  constructor(locale?: unknown) {
    this.locale = emailLocale(locale);
    this.s = tr(this.locale);
  }
  private get html() {
    return this.cards[this.cards.length - 1];
  }
  /** Start a new card, unless this one is still empty. */
  card() {
    if (this.html.length) this.cards.push([]);
    return this;
  }
  eyebrow(t: string) {
    this.html.push(L.eyebrow(t));
    return this;
  }
  headline(t: string) {
    this.html.push(L.headline(t));
    this.text.push(t, "");
    return this;
  }
  h2(t: string) {
    this.html.push(L.h2(t));
    this.text.push("", t.toUpperCase(), "");
    return this;
  }
  p(t: string, opts: { muted?: boolean; small?: boolean } = {}) {
    this.html.push(L.p(t, opts));
    this.text.push(t, "");
    return this;
  }
  /** A paragraph with one link inside it, written as "before [label] after". */
  pLink(before: string, href: string, label: string, after = "", opts: { muted?: boolean; small?: boolean } = {}) {
    // A code stays on one line.
    const lead = L.esc(before).replace(/10IS-[A-Z0-9-]+/g, (c) => `<span style="white-space:nowrap">${c}</span>`);
    this.html.push(L.p(`${lead}${L.link(href, label)}${L.esc(after)}`, { ...opts, raw: true }));
    this.text.push(`${before}${label} (${href})${after}`, "");
    return this;
  }
  button(href: string, label: string, kind?: L.ButtonKind) {
    this.html.push(L.button(href, label, kind));
    this.text.push(`${label}: ${href}`, "");
    return this;
  }
  /** Air between a button and the words under it. */
  after() {
    this.html.push(L.gap());
    return this;
  }
  /** Numbered steps, or `numbered: false` for points with no order. */
  steps(items: Array<{ title: string; body: string; done?: boolean }>, numbered = true) {
    this.html.push(L.steps(items, numbered));
    items.forEach((it, i) => this.text.push(`${it.done ? "✓" : numbered ? `${i + 1}.` : "•"} ${it.title}: ${it.body}`));
    this.text.push("");
    return this;
  }
  note(t: string, label?: string) {
    this.html.push(L.note(t, label));
    this.text.push(`${label ? `${label} ` : ""}${t}`, "");
    return this;
  }
  /** A hevini.com code on its own card. `main` when the code is what the email is about. */
  discount(o: { eyebrow: string; title: string; code: string; href: string; lead: string; fine: string; main?: boolean }) {
    const d = this.s.discount;
    this.card().html.push(L.discountBlock({ ...o, button: d.button }));
    this.text.push(`${o.eyebrow.toUpperCase()}: ${o.title.toUpperCase()}`, o.lead, `${d.yourCode}: ${o.code}`, `${d.shopWithIt}: ${o.href}`, o.fine, "");
    return this;
  }
  rackets(rows: RacketHealth[], last = false) {
    const label = (r: RacketHealth) => racketLabel(r, this.locale);
    this.html.push(
      L.racketTable(
        rows.map((r) => L.racketRow({ name: r.name, detail: r.detail, freshness: r.freshness, status: r.status, label: label(r) })),
        last,
      ),
    );
    rows.forEach((r) => this.text.push(`• ${r.name}${r.detail ? ` (${r.detail})` : ""}: ${label(r)}`));
    this.text.push("");
    return this;
  }
  stats(items: Array<{ value: string; label: string }>) {
    this.html.push(L.stats(items));
    items.forEach((s) => this.text.push(`${s.label}: ${s.value}`));
    this.text.push("");
    return this;
  }
  signoff(t?: string) {
    const s = this.s.signoff;
    this.bye = L.signoff(t ?? s.default, s.team, s.reply);
    this.text.push("", t ?? s.default, s.team, `Hevini Sporting · ${s.reply}`);
    return this;
  }
  render(c: Common, o: { subject: string; preheader: string; tag?: string; reason: string; unsubscribeLabel?: string }): Rendered {
    const settingsUrl = `${c.appUrl}/account?tab=notifications`;
    const unsubscribe = c.unsubscribe ? { url: c.unsubscribe.url, label: o.unsubscribeLabel ?? this.s.unsubscribe } : undefined;
    const words = { lang: this.locale, emailSettings: this.s.layout.emailSettings, madeBy: this.s.layout.madeBy };
    const html = L.layout({
      preheader: o.preheader,
      tag: o.tag,
      cards: this.cards.filter((c) => c.length).map((c) => c.join("\n")),
      signoff: this.bye,
      reason: o.reason,
      unsubscribe,
      settingsUrl,
      postalAddress: c.postalAddress,
      appUrl: c.appUrl,
      ...words,
    });
    const text = [...this.text, L.textFooter({ reason: o.reason, unsubscribe, settingsUrl, postalAddress: c.postalAddress, ...words })]
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { subject: o.subject, preheader: o.preheader, html, text };
  }
}

export interface CodeLink {
  code: string;
  href: string;
}

/** What someone has at hevini.com. Emails only mention Hevini once the shop takes our codes. */
export interface HeviniData {
  /** Their one-time welcome code, when it works at checkout. */
  code: CodeLink | null;
  /** Their member code, when they're a Pro or Club member and it works at checkout. */
  member: CodeLink | null;
  /** hevini.com takes 10IS codes and this person is on the free plan, so tell them what Pro gets them there. */
  heviniOpen: boolean;
  /** hevini.com isn't taking codes yet: tell a free member their $10 code arrives the day it opens. */
  codeComing?: boolean;
}

export interface WelcomeData extends Common, HeviniData {
  joined: string;
}

/** Lines that support the email but aren't what it asks for. */
const quiet = { small: true, muted: true };

const M = HEVINI_PERK.member;
const W = HEVINI_PERK.welcome;
/** The member code's fine print, in English (the member code email stays English: hevini.com is a US store). */
export const MEMBER_FINE = `Every order of $${M.minOrder} or more, for as long as you're a member. It's yours alone: one code per member, and it stops working if your plan ends.`;

/** hevini.com's amounts in the reader's language. Always US dollars: it's a US store. */
const amounts = (locale: Locale) => ({ mOff: usd(M.amount, locale), mMin: usd(M.minOrder, locale), wOff: usd(W.amount, locale), wMin: usd(W.minOrder, locale) });

/** The member code block. */
function memberBlock(doc: Doc, member: CodeLink, lead: string, main = false) {
  const h = doc.s.hevini;
  const a = amounts(doc.locale);
  return doc.discount({ eyebrow: h.memberEyebrow, title: h.memberTitle(a.mOff, a.mMin), code: member.code, href: member.href, lead, main, fine: doc.locale === "en" ? MEMBER_FINE : h.memberFine(a.mMin) });
}

/** The day-0 Hevini block: the member code for members; for everyone else, the welcome code plus what Pro gets them. */
function heviniWelcome(doc: Doc, d: HeviniData & { appUrl: string }, who: "player" | "stringer") {
  const h = doc.s.hevini;
  const a = amounts(doc.locale);
  const us = who === "player" ? h.usPlayer : h.usStringer;
  if (d.member) return memberBlock(doc, d.member, h.memberLead(us));
  if (d.code) {
    doc.discount({
      eyebrow: h.welcomeEyebrow,
      title: h.welcomeTitle(a.wOff),
      code: d.code.code,
      href: d.code.href,
      lead: h.welcomeLead(us),
      fine: h.welcomeFine(a.wMin),
    });
  } else if (d.codeComing) {
    doc.card().note(h.codeComing(us, a.wOff, a.wMin), h.codeComingLabel);
  }
  if (d.heviniOpen) memberUpsell(doc.after(), d.appUrl);
  return doc;
}

/** One line telling a free member what Pro gets them at Hevini. */
function memberUpsell(doc: Doc, appUrl: string) {
  const h = doc.s.hevini;
  const a = amounts(doc.locale);
  return doc.pLink(h.upsell(h.perkLine(a.mOff, a.mMin)), `${appUrl}/pricing`, h.seePro, ".", quiet);
}

/** The last welcome email's reminder of the code they have. */
function heviniReminder(doc: Doc, d: HeviniData & { appUrl: string }) {
  const h = doc.s.hevini;
  const a = amounts(doc.locale);
  if (d.member) return doc.card().pLink(h.remindMember(d.member.code, a.mOff, a.mMin), d.member.href, "hevini.com", ".", quiet);
  if (d.code) {
    doc.card().pLink(h.remindWelcome(d.code.code, a.wOff, a.wMin), d.code.href, "hevini.com", ".", quiet);
    if (d.heviniOpen) memberUpsell(doc, d.appUrl);
  }
  return doc;
}

function welcomePreheader(doc: Doc, d: HeviniData, base: string) {
  const h = doc.s.hevini;
  const a = amounts(doc.locale);
  if (d.member) return h.preMember(base, a.mOff, a.mMin);
  if (d.code) return h.preCode(base, a.wOff);
  return `${base}.`;
}

/** Footer reason and unsubscribe label shared by the four welcome emails. */
const welcomeRender = (doc: Doc, d: WelcomeData, n?: number) => ({
  tag: n ? doc.s.welcome.tagOf(n) : doc.s.welcome.tag,
  reason: doc.s.welcome.reason(d.joined),
  unsubscribeLabel: doc.s.unsubscribe,
});

// ─── Welcome series: players ────────────────────────────────────────────────

export function playerWelcome(d: WelcomeData): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.playerWelcome;
  const hi = doc.s.hi(d.firstName);
  doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.thanks(hi))
    .p(s.intro)
    .steps(s.steps)
    .button(`${d.appUrl}/bag`, s.button);
  heviniWelcome(doc, d, "player");
  return doc.signoff().render(d, {
    subject: s.subject(d.firstName),
    preheader: d.code || d.member ? welcomePreheader(doc, d, s.preBase) : s.pre,
    ...welcomeRender(doc, d),
  });
}

export function playerAddRacket(d: WelcomeData): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.playerAddRacket;
  return doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.lead(doc.s.hi(d.firstName)))
    .p(s.body)
    .note(s.note, s.noteLabel)
    .button(`${d.appUrl}/bag`, s.button)
    .signoff()
    .render(d, { subject: s.subject, preheader: s.pre, ...welcomeRender(doc, d, 2) });
}

export function playerReminders(d: WelcomeData & { facts: PlayerFacts }): Rendered {
  const f = d.facts;
  const doc = new Doc(d.locale);
  const s = doc.s.playerReminders;
  const target = f.racketCount === 0 || !f.hasJob ? `${d.appUrl}/bag` : `${d.appUrl}/account?tab=notifications`;
  const done = [f.racketCount > 0, f.hasJob, f.remindersOn];
  return doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.lead(doc.s.hi(d.firstName)))
    .steps(s.steps.map((st, i) => ({ ...st, done: done[i] })))
    .button(target, f.racketCount === 0 ? s.addRacket : f.hasJob ? s.turnOn : s.logRestring)
    .after()
    .p(s.calendar, { muted: true, small: true })
    .signoff()
    .render(d, { subject: s.subject, preheader: s.pre, ...welcomeRender(doc, d, 3) });
}

export function playerStringer(d: WelcomeData & { facts: PlayerFacts }): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.playerStringer;
  doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.lead(doc.s.hi(d.firstName)))
    .p(s.body)
    .p(s.invite)
    .button(`${d.appUrl}/stringers`, d.facts.hasStringer ? s.book : s.find);
  heviniReminder(doc, d);
  return doc.signoff(doc.s.welcome.done).render(d, {
    subject: d.facts.hasStringer ? s.subjectBook : s.subjectFind,
    preheader: s.pre,
    ...welcomeRender(doc, d, 4),
  });
}

// ─── Welcome series: stringers ──────────────────────────────────────────────

export interface StringerWelcomeData extends WelcomeData {
  shop: { name: string; slug: string } | null;
}

export function stringerWelcome(d: StringerWelcomeData): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.stringerWelcome;
  doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.thanks(doc.s.hi(d.firstName)))
    .p(s.intro)
    .steps(s.steps.map((st, i) => (i === 0 ? { ...st, done: !!d.shop } : st)))
    .button(d.shop ? `${d.appUrl}/shop` : `${d.appUrl}/shop/new`, d.shop ? s.open : s.setUp);
  heviniWelcome(doc, d, "stringer");
  return doc.signoff(doc.s.welcome.fullQueue).render(d, {
    subject: s.subject(d.firstName),
    preheader: d.code || d.member ? welcomePreheader(doc, d, s.preBase) : s.pre,
    ...welcomeRender(doc, d),
  });
}

export function stringerShareLink(d: StringerWelcomeData): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.stringerShareLink;
  const hi = doc.s.hi(d.firstName);
  if (!d.shop) {
    return doc
      .eyebrow(s.noShopEyebrow)
      .headline(s.noShopHeadline)
      .p(s.noShopLead(hi))
      .p(s.noShopBody)
      .button(`${d.appUrl}/shop/new`, s.setUp)
      .signoff()
      .render(d, { subject: s.noShopSubject, preheader: s.noShopPre, ...welcomeRender(doc, d, 2) });
  }
  const url = `${d.appUrl}/shops/${d.shop.slug}`;
  return doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.lead(hi, d.shop.name))
    .pLink(s.linkLabel, url, url.replace(/^https?:\/\//, ""))
    .steps(s.steps)
    .button(url, s.button)
    .signoff()
    .render(d, { subject: s.subject, preheader: s.pre(d.shop.name), ...welcomeRender(doc, d, 2) });
}

export function stringerWalkIns(d: StringerWelcomeData): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.stringerWalkIns;
  return doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.lead(doc.s.hi(d.firstName)))
    .steps(s.steps)
    .note(s.note)
    .button(`${d.appUrl}/shop`, d.shop ? s.log : s.setUp)
    .signoff()
    .render(d, { subject: s.subject, preheader: s.pre, ...welcomeRender(doc, d, 3) });
}

export function stringerOwnBag(d: StringerWelcomeData & { facts: PlayerFacts }): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.stringerOwnBag;
  const done = [d.facts.racketCount > 0, d.facts.hasJob, d.facts.remindersOn];
  doc
    .eyebrow(s.eyebrow)
    .headline(s.headline)
    .p(s.lead(doc.s.hi(d.firstName)))
    .p(s.body)
    .steps(s.steps.map((st, i) => ({ ...st, done: done[i] })))
    .button(`${d.appUrl}/bag`, s.button);
  heviniReminder(doc, d);
  return doc.signoff(doc.s.welcome.doneStringer).render(d, { subject: s.subject, preheader: s.pre, ...welcomeRender(doc, d, 4) });
}

// ─── Weekly ─────────────────────────────────────────────────────────────────

/** A rotating tip, so even a short weekly email teaches something. English; each language has its own list in strings.ts, same order. */
export const TIPS = tr("en").weekly.tips;

export function tipFor(weekKey: string, locale?: unknown) {
  let h = 0;
  for (const c of weekKey) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const tips = tr(locale).weekly.tips;
  return tips[h % tips.length];
}

/** The weekly email's Hevini line: the member's code, or what Pro gets a free member. */
function heviniWeekly(doc: Doc, d: Pick<HeviniData, "member" | "heviniOpen"> & { appUrl: string }) {
  const h = doc.s.hevini;
  const a = amounts(doc.locale);
  if (d.member) {
    doc.pLink(h.weeklyMember(d.member.code, a.mOff, a.mMin), d.member.href, h.weeklyShop, ".", quiet);
  } else if (d.heviniOpen) {
    doc.p(h.weeklyUpsell(h.perkLine(a.mOff, a.mMin)), { muted: true, small: true });
  }
  return doc;
}

export interface PlayerWeeklyData extends Common, Pick<HeviniData, "member" | "heviniOpen"> {
  tag: string;
  weekKey: string;
  rackets: RacketHealth[];
  due: RacketHealth[];
  stringer: { name: string; slug: string | null } | null;
}

export function playerWeekly(d: PlayerWeeklyData): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.playerWeekly;
  const anyOverdue = d.due.some((r) => r.status === "overdue");
  const book = d.stringer?.slug ? { href: `${d.appUrl}/shops/${d.stringer.slug}`, label: s.bookShop(d.stringer.name) } : { href: `${d.appUrl}/bag`, label: s.book };
  doc
    .eyebrow(s.eyebrow)
    .headline(anyOverdue ? s.headlineOverdue : s.headlineSoon)
    .p(s.status(doc.s.hi(d.firstName), d.due, anyOverdue))
    .rackets(d.rackets)
    .button(book.href, book.label)
    .after()
    .pLink(s.strungBefore, `${d.appUrl}/bag`, s.strungLink, s.strungAfter, quiet)
    .card()
    .note(tipFor(d.weekKey, doc.locale), doc.s.weekly.tipLabel);
  heviniWeekly(doc, d);
  return doc.signoff().render(d, {
    subject: s.subject(d.due),
    preheader: `${d.rackets.map((r) => `${r.name}: ${racketLabel(r, doc.locale)}`).join(" · ")}`,
    tag: d.tag,
    reason: doc.s.weekly.reason(emailConfig.weeklyDay),
    unsubscribeLabel: doc.s.unsubscribe,
  });
}

export interface StringerWeeklyData extends Common, Pick<HeviniData, "member" | "heviniOpen"> {
  tag: string;
  weekKey: string;
  /** currency: the shop's prices (shops.currency, null = USD). country: for number formatting. */
  shop: { name: string; slug: string; plan: string; currency?: string | null; country?: string | null };
  week: ShopWeek;
  own: { rackets: RacketHealth[]; due: RacketHealth[] };
}

export function stringerWeekly(d: StringerWeeklyData): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.stringerWeekly;
  const w = d.week;
  const revenue = money(w.revenueCents, { currency: d.shop.currency, locale: doc.locale, country: d.shop.country });
  doc
    .eyebrow(s.eyebrow)
    .headline(s.headline(d.shop.name))
    .p(`${doc.s.hi(d.firstName)} ${w.waiting > 0 ? s.waiting(w.waiting) : w.finished > 0 ? s.finished(w.finished) : s.stands}`)
    .stats([
      { value: String(w.newBookings), label: s.statNew },
      { value: String(w.finished), label: s.statFinished },
      { value: revenue, label: s.statRevenue },
      { value: String(w.inQueue), label: s.statQueue },
    ]);
  if (w.customersDue > 0) doc.note(s.customersDue(w.customersDue), s.customersDueLabel);
  doc.button(`${d.appUrl}/shop`, w.waiting ? s.review : s.openQueue);
  if (d.own.due.length) {
    doc.card().h2(s.ownRackets).rackets(d.own.rackets, true);
  }
  doc.card();
  heviniWeekly(doc, d);
  if (w.walkIns === 0) doc.p(s.walkInTip, { muted: true, small: true });
  const subject =
    w.waiting > 0
      ? s.subjectWaiting(w.waiting, d.shop.name)
      : w.finished > 0
        ? s.subjectFinished(w.finished, d.shop.name)
        : w.customersDue > 0
          ? s.subjectDue(w.customersDue)
          : s.subjectWeek(d.shop.name);
  return doc.signoff(doc.s.welcome.fullQueue).render(d, {
    subject,
    preheader: s.pre(w.newBookings, w.finished, revenue, w.inQueue),
    tag: d.tag,
    reason: doc.s.weekly.reason(emailConfig.weeklyDay),
    unsubscribeLabel: doc.s.unsubscribe,
  });
}

// ─── Opening day: the $10 welcome code for people who joined before the shop opened ──
// Stays English for everyone: it's about hevini.com, a US store priced in dollars.

export interface WelcomeCodeData extends Common {
  code: CodeLink;
}

export function welcomeCodeEmail(d: WelcomeCodeData): Rendered {
  const doc = new Doc("en");
  const hi = doc.s.hi(d.firstName);
  doc
    .eyebrow("hevini.com is open")
    .headline("Your $10 is ready.")
    .p(
      `${hi} you joined 10IS before Hevini's shop opened, and we promised you a code for the day it did. Today's the day: tennis clothing and rackets from the team behind 10IS.`,
    );
  doc.discount({
    eyebrow: "hevini.com · just for you",
    title: `$${W.amount} off your first order`,
    code: d.code.code,
    href: d.code.href,
    main: true,
    lead: "It's yours alone. Tap the button and it's applied at checkout.",
    fine: `One use, on an order of $${W.minOrder} or more.`,
  });
  memberUpsell(doc.after(), d.appUrl);
  return doc.signoff().render(d, {
    subject: `hevini.com is open: here's your $${W.amount}`,
    preheader: `${d.code.code} takes $${W.amount} off your first hevini.com order of $${W.minOrder}+.`,
    tag: "hevini.com",
    reason: "You're getting this because you joined 10IS and asked for tips and offers.",
  });
}

// ─── Member code (transactional: part of a paid plan) ───────────────────────
// Stays English for everyone: it's about hevini.com, a US store priced in dollars.

export interface MemberCodeData extends Common {
  plan: string;
  member: CodeLink;
  /** A yearly replacement for a code they already had. */
  renewal: boolean;
}

export function memberCodeEmail(d: MemberCodeData): Rendered {
  const doc = new Doc("en");
  const hi = doc.s.hi(d.firstName);
  doc
    .eyebrow(`10IS ${d.plan} · Hevini member price`)
    .headline(d.renewal ? "Your new Hevini member code." : "Member pricing at Hevini, switched on.")
    .p(
      d.renewal
        ? `${hi} member codes are refreshed once a year, so here's your new one. The old code has stopped working.`
        : `${hi} thanks for being a 10IS ${d.plan} member. It comes with member pricing at hevini.com, Hevini's own shop for tennis clothing and rackets.`,
    );
  memberBlock(doc, d.member, "Tennis clothing and rackets at hevini.com. Tap the button and the code is applied at checkout.", true);
  doc
    .card()
    .steps([
      { title: "Every order, not just the first", body: `Use it on any order of $${M.minOrder} or more. Up to ${M.usesPerCode} orders a year.` },
      { title: "Only while you're a member", body: "If your plan ends, the code stops working. Come back and you get a new one." },
      { title: "Always in your account", body: "Account → Plan & billing shows your code and whether it's active." },
    ], false)
    .button(`${d.appUrl}/account?tab=plan`, "See it in my account", "secondary")
    .after()
    .p("Hevini never gets special treatment inside 10IS: your string pick and the where-to-buy list never favor Hevini, and if Hevini appears there it says “our own shop”.", { muted: true, small: true });
  return doc.signoff().render(d, {
    subject: d.renewal ? "Your new Hevini member code" : `Your Hevini member code: $${M.amount} off every order of $${M.minOrder}+`,
    preheader: `${d.member.code}: $${M.amount} off every hevini.com order of $${M.minOrder}+, for as long as you're a member.`,
    reason: `You're getting this because your 10IS ${d.plan} plan includes Hevini member pricing.`,
  });
}

// ─── Reminders (transactional) ──────────────────────────────────────────────

export interface ReminderData extends Common {
  due: RacketHealth[];
}

/** The reminder's subject in the reader's language: "Time to restring Match racket". */
export function reminderSubject(due: Array<{ name: string }>, locale?: unknown) {
  const s = tr(locale).reminder;
  return due.length === 1 ? s.subjectOne(due[0].name) : s.subjectMany(due.length);
}

/** Leave out `subject` and it's written in the reader's language. */
export function reminderEmail(d: ReminderData, subject?: string): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.reminder;
  return doc
    .eyebrow(s.eyebrow)
    .headline(d.due.length === 1 ? s.headlineOne(d.due[0].name) : s.headlineMany)
    .p(s.lead(doc.s.hi(d.firstName)))
    .rackets(d.due)
    .p(s.body)
    .button(`${d.appUrl}/bag`, s.button)
    .signoff()
    .render(d, {
      subject: subject ?? reminderSubject(d.due, doc.locale),
      preheader: d.due.map((r) => `${r.name}: ${racketLabel(r, doc.locale)}`).join(" · "),
      reason: s.reason,
      unsubscribeLabel: s.unsub,
    });
}

// ─── "Your reminders are off" (marketing, sent once from Admin) ─────────────

/** To players who saved a racket before saving one asked when it was last strung. `racket` is their name for it. */
export function remindersOnEmail(d: Common & { racket: string }): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.remindersOn;
  return doc
    .eyebrow(s.eyebrow)
    .headline(s.subject(d.racket))
    .p(s.lead(doc.s.hi(d.firstName), d.racket))
    .p(s.body)
    .button(`${d.appUrl}/bag?utm_source=email&utm_medium=email&utm_campaign=reminders-on`, doc.s.reminder.button)
    .signoff()
    .render(d, { subject: s.subject(d.racket), preheader: s.pre, reason: s.reason });
}

// ─── Booking updates (transactional) ────────────────────────────────────────

/** A booking email from finished words. The footer and sign-off follow `d.locale`. */
export function bookingEmail(
  d: Common,
  o: { subject: string; eyebrow: string; headline: string; lines: string[]; button: { href: string; label: string } },
): Rendered {
  const doc = new Doc(d.locale).eyebrow(o.eyebrow).headline(o.headline);
  for (const l of o.lines) doc.p(l);
  return doc.button(o.button.href, o.button.label).signoff().render(d, {
    subject: o.subject,
    preheader: o.lines[0] ?? o.headline,
    reason: doc.s.booking.reason,
  });
}

/** The status label a booking email's subject starts with ("Ready for pickup · Pure Aero"). */
export function bookingStatusLabel(status: string, locale?: unknown) {
  return tr(locale).booking.status[status] ?? status;
}

/** "Confirmed", "Ready for pickup" or "Declined", in the player's language. */
export function bookingUpdateEmail(
  d: Common,
  o: { status: "accepted" | "ready" | "declined"; racketLabel: string; shopName: string; walkIn: boolean; claimCode?: string | null },
): Rendered {
  const s = tr(d.locale).booking;
  const { status, racketLabel: racket, shopName: shop } = o;
  const eyebrow = status === "ready" ? s.eyebrowReady : status === "accepted" ? s.eyebrowAccepted : s.eyebrowUpdate;
  const line =
    status === "ready"
      ? s.lineReady(racket, shop)
      : status === "accepted"
        ? o.walkIn
          ? s.lineQueued(racket, shop)
          : s.lineAccepted(racket, shop)
        : s.lineDeclined(shop);
  const subject = `${s.status[status]} · ${racket}`;
  if (o.walkIn) {
    return bookingEmail(d, {
      subject,
      eyebrow,
      headline: status === "ready" ? s.headlineReady : s.headlineQueued,
      lines: [line, s.walkInLine(shop)],
      button: { href: `${d.appUrl}/r/${o.claimCode}`, label: s.addRacket },
    });
  }
  return bookingEmail(d, {
    subject,
    eyebrow,
    headline: status === "ready" ? s.headlineReady : status === "accepted" ? s.headlineAccepted : s.headlineDeclined,
    lines: [line],
    button: status === "declined" ? { href: `${d.appUrl}/stringers`, label: s.findAnother } : { href: `${d.appUrl}/bookings`, label: s.track },
  });
}

/** "Your racket is still waiting at Baseline Stringing." */
export function pickupReminderEmail(
  d: Common,
  o: { racketLabel: string; shopName: string; days: number; where: string; openingHours?: string | null; phone?: string | null },
): Rendered {
  const s = tr(d.locale).pickup;
  return bookingEmail(d, {
    subject: s.subject(o.racketLabel, o.shopName),
    eyebrow: s.eyebrow,
    headline: s.headline,
    lines: [s.line(o.shopName, o.racketLabel, o.days, o.where), ...(o.openingHours ? [s.hours(o.openingHours)] : []), ...(o.phone ? [s.call(o.phone)] : [])],
    button: { href: `${d.appUrl}/bookings`, label: s.button },
  });
}

// ─── Your stringer joined (transactional) ───────────────────────────────────

export function stringerJoined(d: Common & { shop: { name: string; slug: string; city: string | null } }): Rendered {
  const doc = new Doc(d.locale);
  const s = doc.s.stringerJoined;
  const book = `${d.appUrl}/shops/${d.shop.slug}?book=1`;
  return doc
    .eyebrow(s.eyebrow)
    .headline(s.headline(d.shop.name))
    .p(s.body(d.shop.city))
    .button(book, s.book(d.shop.name))
    .after()
    .p(s.thanks, { muted: true, small: true })
    .signoff()
    .render(d, {
      subject: s.subject(d.shop.name),
      preheader: s.pre(d.shop.name),
      reason: s.reason,
    });
}

// ─── Password reset (transactional) ─────────────────────────────────────────

/** The password reset / set-a-password email, in the reader's language. The plain-text version keeps its own shorter words. */
export function passwordResetEmail(d: { firstName: string | null; link: string; hasPassword: boolean; locale?: unknown }) {
  const s = tr(d.locale);
  const p = s.password;
  const hi = s.hi(d.firstName);
  const action = d.hasPassword ? p.actionReset : p.actionSet;
  const subject = d.hasPassword ? p.subjectReset : p.subjectSet;
  return {
    subject,
    text: `${hi}\n\n${p.textLine(action)}\n${d.link}\n\n${p.ignore}`,
    html: L.layout({
      preheader: p.htmlLine(action),
      cards: [[L.headline(subject), L.p(hi), L.p(p.htmlLine(action)), L.button(d.link, p.button), L.gap(), L.p(p.ignore, { muted: true, small: true })].join("\n")],
      postalAddress: emailConfig.postalAddress,
      appUrl: emailConfig.appUrl,
      lang: emailLocale(d.locale),
      madeBy: s.layout.madeBy,
    }),
  };
}

// ─── Contact form (to our own inbox) ────────────────────────────────────────

/** What someone wrote in the contact form, for the team. English: only we read it. */
export function contactRequestEmail(d: { subject: string; lines: string[] }) {
  const words = d.lines.map((l) => L.esc(l).replace(/\n/g, "<br>")).join("<br>");
  return {
    subject: d.subject,
    text: d.lines.join("\n"),
    html: L.layout({ preheader: d.lines[0] ?? d.subject, cards: [`${L.h2(d.subject)}\n${L.p(words, { raw: true })}`], appUrl: emailConfig.appUrl }),
  };
}
