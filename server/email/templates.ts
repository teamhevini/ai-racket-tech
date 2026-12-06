import * as L from "./layout";
import type { RacketHealth, PlayerFacts, ShopWeek } from "./context";
import { emailConfig } from "./config";
import { HEVINI_PERK, MEMBER_PERK_LINE } from "@shared/perk";

/**
 * Every 10IS email's words, in one file, so the voice stays the same:
 * a tennis friend who strings rackets, not a software company.
 *
 * Each email is built once into both HTML and plain text, so the two never drift apart.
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
}

class Doc {
  html: string[] = [];
  text: string[] = [];
  eyebrow(t: string, color?: string) {
    this.html.push(L.eyebrow(t, color));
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
  pLink(before: string, href: string, label: string, after = "") {
    this.html.push(L.p(`${L.esc(before)}${L.link(href, label)}${L.esc(after)}`, { raw: true }));
    this.text.push(`${before}${label} (${href})${after}`, "");
    return this;
  }
  button(href: string, label: string, opts?: Parameters<typeof L.button>[2]) {
    this.html.push(L.button(href, label, opts));
    this.text.push(`${label}: ${href}`, "");
    return this;
  }
  steps(items: Array<{ title: string; body: string; done?: boolean }>) {
    this.html.push(L.steps(items));
    items.forEach((it, i) => this.text.push(`${it.done ? "✓" : `${i + 1}.`} ${it.title}: ${it.body}`));
    this.text.push("");
    return this;
  }
  note(t: string, tone?: "grass" | "red" | "soft", label?: string) {
    this.html.push(L.note(`${label ? `<strong>${L.esc(label)}</strong> ` : ""}${L.esc(t)}`, tone));
    this.text.push(`${label ? `${label} ` : ""}${t}`, "");
    return this;
  }
  discount(o: { eyebrow: string; title: string; code: string; href: string; lead: string; fine: string }) {
    this.html.push(L.discountBlock(o));
    this.text.push(`${o.eyebrow.toUpperCase()}: ${o.title.toUpperCase()}`, o.lead, `Your code: ${o.code}`, `Shop with it applied: ${o.href}`, o.fine, "");
    return this;
  }
  rackets(rows: RacketHealth[]) {
    this.html.push(
      L.racketTable(
        rows.map((r) => L.racketRow({ name: r.name, detail: r.detail, freshness: r.freshness, status: r.status, label: r.label })),
      ),
    );
    rows.forEach((r) => this.text.push(`• ${r.name}${r.detail ? ` (${r.detail})` : ""}: ${r.label}`));
    this.text.push("");
    return this;
  }
  stats(items: Array<{ value: string; label: string }>) {
    this.html.push(L.stats(items));
    items.forEach((s) => this.text.push(`${s.label}: ${s.value}`));
    this.text.push("");
    return this;
  }
  divider() {
    this.html.push(L.divider());
    return this;
  }
  signoff(t?: string) {
    this.html.push(L.signoff(t));
    this.text.push("", t ?? "See you on court,", "The 10IS team", "Hevini Sporting · just hit reply, it comes straight to us");
    return this;
  }
  render(c: Common, o: { subject: string; preheader: string; tag?: string; reason: string; unsubscribeLabel?: string }): Rendered {
    const settingsUrl = `${c.appUrl}/account?tab=notifications`;
    const unsubscribe = c.unsubscribe ? { url: c.unsubscribe.url, label: o.unsubscribeLabel ?? "Unsubscribe" } : undefined;
    const html = L.layout({
      preheader: o.preheader,
      tag: o.tag,
      body: this.html.join("\n"),
      reason: o.reason,
      unsubscribe,
      settingsUrl,
      postalAddress: c.postalAddress,
      appUrl: c.appUrl,
    });
    const text = [...this.text, L.textFooter({ reason: o.reason, unsubscribe, settingsUrl, postalAddress: c.postalAddress })]
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    return { subject: o.subject, preheader: o.preheader, html, text };
  }
}

const hi = (name: string | null) => (name ? `Hi ${name},` : "Hi,");
const WELCOME_REASON = (joined: string) => `You're getting this because you joined 10IS on ${joined} and asked for tips. It's one of four short welcome emails.`;
const WELCOME_UNSUB = "Unsubscribe";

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

const M = HEVINI_PERK.member;
const W = HEVINI_PERK.welcome;
export const MEMBER_FINE = `Every order of $${M.minOrder} or more, for as long as you're a member. It's yours alone: one code per member, and it stops working if your plan ends.`;

/** The member code block. */
function memberBlock(doc: Doc, member: CodeLink, lead: string) {
  return doc.discount({ eyebrow: "hevini.com · member price", title: `$${M.amount} off every order of $${M.minOrder}+`, code: member.code, href: member.href, lead, fine: MEMBER_FINE });
}

/** The day-0 Hevini block: the member code for members; for everyone else, the welcome code plus what Pro gets them. */
function heviniWelcome(doc: Doc, d: HeviniData & { appUrl: string }, who: "player" | "stringer") {
  const us = who === "player" ? "We're Hevini, the team behind 10IS. We also make tennis clothing and sell rackets at hevini.com." : "We're Hevini, the team behind 10IS. Rackets and court clothing at hevini.com.";
  if (d.member) return memberBlock(doc, d.member, `${us} Your membership comes with member pricing there. Here's your code:`);
  if (d.code) {
    doc.discount({
      eyebrow: "hevini.com · just for you",
      title: `$${W.amount} off your first order`,
      code: d.code.code,
      href: d.code.href,
      lead: `${us} Here's a code that's yours alone:`,
      fine: `One use, on an order of $${W.minOrder} or more. The button applies it for you.`,
    });
  } else if (d.codeComing) {
    doc.note(`${us} The shop opens soon, and you get $${W.amount} off your first order of $${W.minOrder}+. Your own code arrives by email the day it opens.`, "soft", "hevini.com:");
  }
  if (d.heviniOpen) memberUpsell(doc, d.appUrl);
  return doc;
}

/** One line telling a free member what Pro gets them at Hevini. */
function memberUpsell(doc: Doc, appUrl: string) {
  return doc.pLink(`Pro and Club members get ${MEMBER_PERK_LINE}. `, `${appUrl}/pricing`, "See Pro", ".");
}

/** The last welcome email's reminder of the code they have. */
function heviniReminder(doc: Doc, d: HeviniData & { appUrl: string }) {
  if (d.member) return doc.divider().pLink(`Your member code ${d.member.code} takes $${M.amount} off every order of $${M.minOrder}+ at `, d.member.href, "hevini.com", ".");
  if (d.code) {
    doc.divider().pLink(`Still got your Hevini code? ${d.code.code} takes $${W.amount} off a first order of $${W.minOrder}+ at `, d.code.href, "hevini.com", ".");
    if (d.heviniOpen) memberUpsell(doc, d.appUrl);
  }
  return doc;
}

function welcomePreheader(d: HeviniData, base: string) {
  if (d.member) return `${base}, plus your Hevini member code: $${M.amount} off every order of $${M.minOrder}+.`;
  if (d.code) return `${base}, plus $${W.amount} off your first hevini.com order with your own code.`;
  return `${base}.`;
}

// ─── Welcome series: players ────────────────────────────────────────────────

export function playerWelcome(d: WelcomeData): Rendered {
  const doc = new Doc()
    .eyebrow("Welcome to 10IS")
    .headline("Fresh strings, every time you play.")
    .p(`${hi(d.firstName)} thanks for joining.`)
    .p(
      "10IS keeps track of what's in your racket and tells you when it's time for a restring: before the ball starts flying long and your arm starts complaining. Three things get you set up:",
    )
    .steps([
      { title: "Add your racket", body: "Frame, and how many hours a week you play. About a minute." },
      { title: "Log your last restring", body: "A rough date and the string is plenty. That starts the clock." },
      { title: "Turn on reminders", body: "One email per set of strings, when they're past their best. Never spam." },
    ])
    .button(`${d.appUrl}/bag`, "Add my racket");
  heviniWelcome(doc, d, "player");
  return doc.signoff().render(d, {
    subject: d.firstName ? `Welcome to 10IS, ${d.firstName}` : "Welcome to 10IS",
    preheader: d.code || d.member ? welcomePreheader(d, "Set up your bag in two minutes") : "Set up your bag in two minutes and we'll tell you when your strings are done.",
    tag: "Welcome",
    reason: WELCOME_REASON(d.joined),
    unsubscribeLabel: WELCOME_UNSUB,
  });
}

export function playerAddRacket(d: WelcomeData): Rendered {
  return new Doc()
    .eyebrow("Your bag")
    .headline("Which racket are you playing?")
    .p(`${hi(d.firstName)} 10IS really starts working once it knows your frame.`)
    .p("Add it with how often you play, and we'll work out how long your strings should last. Two rackets in the bag? Add both: the free plan holds three.")
    .note(
      "Polyester goes dead after about 20 hours of play, even if it never breaks. Multifilament and gut last roughly twice that. That's why the hours you play matter more than the date.",
      "grass",
      "Stringer's rule of thumb:",
    )
    .button(`${d.appUrl}/bag`, "Add my racket")
    .signoff()
    .render(d, {
      subject: "Which racket are you playing?",
      preheader: "Add it to 10IS in a minute and we'll keep an eye on the strings.",
      tag: "Welcome · 2 of 4",
      reason: WELCOME_REASON(d.joined),
      unsubscribeLabel: WELCOME_UNSUB,
    });
}

export function playerReminders(d: WelcomeData & { facts: PlayerFacts }): Rendered {
  const f = d.facts;
  const target = f.racketCount === 0 || !f.hasJob ? `${d.appUrl}/bag` : `${d.appUrl}/account?tab=notifications`;
  return new Doc()
    .eyebrow("Restring reminders")
    .headline("When did you last restring?")
    .p(`${hi(d.firstName)} this is the bit that makes 10IS useful. Once we know when your racket was last strung, we can tell you when it's done.`)
    .steps([
      { title: "Add your racket", body: "So we know the frame and how much you play.", done: f.racketCount > 0 },
      { title: "Log your last restring", body: "Not sure of the date? A best guess beats guessing at the court.", done: f.hasJob },
      { title: "Turn on reminder emails", body: "One email per set of strings, the day they're due.", done: f.remindersOn },
    ])
    .button(target, f.racketCount === 0 ? "Add my racket" : f.hasJob ? "Turn on reminders" : "Log my last restring")
    .p("Prefer your calendar? Open any racket and tap “Add to calendar” for a reminder on the exact day.", { muted: true, small: true })
    .signoff()
    .render(d, {
      subject: "When did you last restring?",
      preheader: "Log it once and 10IS tells you when the strings are done.",
      tag: "Welcome · 3 of 4",
      reason: WELCOME_REASON(d.joined),
      unsubscribeLabel: WELCOME_UNSUB,
    });
}

export function playerStringer(d: WelcomeData & { facts: PlayerFacts }): Rendered {
  const doc = new Doc()
    .eyebrow("Your stringer")
    .headline("Your stringer, two taps away.")
    .p(`${hi(d.firstName)} last tip from us, promise.`)
    .p(
      "Save your stringer in 10IS. When a reminder lands, you book them in two taps, follow the job live (“on the machine”, “ready for pickup”), and the new setup goes straight into your racket's history.",
    )
    .p("Stringer not on 10IS yet? Send them an invite from the app. It's free for shops, and they'll thank you for it.")
    .button(`${d.appUrl}/stringers`, d.facts.hasStringer ? "Book a restring" : "Find my stringer");
  heviniReminder(doc, d);
  return doc.signoff("That's the welcome done. See you on court,").render(d, {
    subject: d.facts.hasStringer ? "Book your next restring in two taps" : "Your stringer, two taps away",
    preheader: "Save your stringer once and booking the next restring takes seconds.",
    tag: "Welcome · 4 of 4",
    reason: WELCOME_REASON(d.joined),
    unsubscribeLabel: WELCOME_UNSUB,
  });
}

// ─── Welcome series: stringers ──────────────────────────────────────────────

export interface StringerWelcomeData extends WelcomeData {
  shop: { name: string; slug: string } | null;
}

export function stringerWelcome(d: StringerWelcomeData): Rendered {
  const doc = new Doc()
    .eyebrow("Welcome to 10IS for stringers")
    .headline("Your stringing bench, online.")
    .p(`${hi(d.firstName)} thanks for bringing your shop to 10IS.`)
    .p(
      "Players book you in two taps and see live status, so the “is it ready?” texts stop. Every job lands in their racket's history, and when those strings die, their reminder sends them straight back to you.",
    )
    .steps([
      { title: "Set up your shop page", body: "Prices, turnaround and hours. Five minutes.", done: !!d.shop },
      { title: "Share your booking link", body: "On Instagram, Google and the sign on your counter." },
      { title: "Log your walk-ins", body: "Customers get a link to add their racket to 10IS, then come back to you when it's due." },
    ])
    .button(d.shop ? `${d.appUrl}/shop` : `${d.appUrl}/shop/new`, d.shop ? "Open my shop" : "Set up my shop");
  heviniWelcome(doc, d, "stringer");
  return doc.signoff("Here's to a full queue,").render(d, {
    subject: d.firstName ? `Welcome to 10IS, ${d.firstName}. Let's fill your queue` : "Welcome to 10IS. Let's fill your queue",
    preheader: d.code || d.member ? welcomePreheader(d, "Your shop page, booking link and walk-ins") : "Your shop page, booking link and walk-ins, in three steps.",
    tag: "Welcome",
    reason: WELCOME_REASON(d.joined),
    unsubscribeLabel: WELCOME_UNSUB,
  });
}

export function stringerShareLink(d: StringerWelcomeData): Rendered {
  if (!d.shop) {
    return new Doc()
      .eyebrow("Your shop page")
      .headline("Your shop page takes five minutes.")
      .p(`${hi(d.firstName)} players can't book you until your shop page is up.`)
      .p("Add your labour price, rush fee, turnaround and opening hours. That's it. You can take bookings straight away, and walk-ins are always unlimited and free.")
      .button(`${d.appUrl}/shop/new`, "Set up my shop")
      .signoff()
      .render(d, {
        subject: "Your shop page takes five minutes",
        preheader: "Prices, turnaround, hours. Then players can book you.",
        tag: "Welcome · 2 of 4",
        reason: WELCOME_REASON(d.joined),
        unsubscribeLabel: WELCOME_UNSUB,
      });
  }
  const url = `${d.appUrl}/shops/${d.shop.slug}`;
  return new Doc()
    .eyebrow("Your booking link")
    .headline("Put your booking link where players look.")
    .p(`${hi(d.firstName)} ${d.shop.name} is live on 10IS. Now let your players know.`)
    .pLink("Your booking link: ", url, url.replace(/^https?:\/\//, ""))
    .steps([
      { title: "Instagram bio and stories", body: "Players tap it, pick a string and a drop-off time. Done." },
      { title: "Google Business profile", body: "Add it as your booking link so search sends people straight to you." },
      { title: "A card on the counter", body: "“Book your next restring at…” Walk-ins become regulars." },
    ])
    .button(url, "See my shop page")
    .signoff()
    .render(d, {
      subject: "Put your booking link where players look",
      preheader: `${d.shop.name} is live. Here's where to share it.`,
      tag: "Welcome · 2 of 4",
      reason: WELCOME_REASON(d.joined),
      unsubscribeLabel: WELCOME_UNSUB,
    });
}

export function stringerWalkIns(d: StringerWelcomeData): Rendered {
  return new Doc()
    .eyebrow("Walk-ins")
    .headline("Turn walk-ins into regulars.")
    .p(`${hi(d.firstName)} most of your work still walks through the door. 10IS can bring those players back too.`)
    .steps([
      { title: "Log the walk-in", body: "From your job queue: name, racket, string and tension. Add their email." },
      { title: "They get a “ready” email", body: "With a private link to add the racket to their own 10IS bag." },
      { title: "Their reminder sends them back", body: "When the strings are due, they rebook you in one tap." },
    ])
    .note("Walk-ins are unlimited on every plan, and they never count towards your booking allowance.", "grass")
    .button(`${d.appUrl}/shop`, d.shop ? "Log a walk-in" : "Set up my shop")
    .signoff()
    .render(d, {
      subject: "Turn walk-ins into regulars",
      preheader: "Log a walk-in with their email and their next reminder brings them back to you.",
      tag: "Welcome · 3 of 4",
      reason: WELCOME_REASON(d.joined),
      unsubscribeLabel: WELCOME_UNSUB,
    });
}

export function stringerOwnBag(d: StringerWelcomeData & { facts: PlayerFacts }): Rendered {
  const doc = new Doc()
    .eyebrow("One more thing")
    .headline("You string everyone else's. Who strings yours?")
    .p(`${hi(d.firstName)} the cobbler's children have no shoes, and the stringer's racket has last spring's poly in it.`)
    .p("Add your own rackets to your 10IS bag and turn on reminders. Same clock your customers get, so you know exactly what they see.")
    .steps([
      { title: "Add your racket", body: "Frame and hours a week.", done: d.facts.racketCount > 0 },
      { title: "Log your last restring", body: "Be honest.", done: d.facts.hasJob },
      { title: "Turn on reminder emails", body: "One per set of strings.", done: d.facts.remindersOn },
    ])
    .button(`${d.appUrl}/bag`, "Open my bag");
  heviniReminder(doc, d);
  return doc.signoff("That's the welcome done. Here's to a full queue,").render(d, {
    subject: "You string everyone else's. Who strings yours?",
    preheader: "Put your own rackets on the same reminder clock your customers get.",
    tag: "Welcome · 4 of 4",
    reason: WELCOME_REASON(d.joined),
    unsubscribeLabel: WELCOME_UNSUB,
  });
}

// ─── Weekly ─────────────────────────────────────────────────────────────────

/** A rotating tip, so even a short weekly email teaches something. */
export const TIPS = [
  "Strings lose tension from the moment they're strung, played or not. A racket that sat in the bag all month isn't fresh.",
  "Breaking strings in under ten hours? Try a thicker gauge (16 instead of 17) before you change the string itself.",
  "Heat kills tension. Don't leave your bag in the car on a hot day.",
  "Sore arm? Drop 2 to 4 lb, or try a multifilament cross. Stiff poly at high tension is the usual suspect.",
  "The old stringer's rule: restring as many times a year as you play a week. Three times a week means three restrings a year, at least.",
  "When your mains stop snapping back into place after a shot, the poly has gone dead. Time for a fresh set.",
  "Hybrid setup: poly mains for spin and control, a soft multi or gut cross for comfort. Best of both.",
  "New strings feel tight for the first hour. Judge a new setup after a full session, not ten minutes.",
];

export function tipFor(weekKey: string) {
  let h = 0;
  for (const c of weekKey) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TIPS[h % TIPS.length];
}

const DAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const WEEKLY_REASON = () =>
  `You're getting this because you asked for 10IS tips and the weekly string check. It comes on ${DAYS[emailConfig.weeklyDay]}, and only when there's something worth saying.`;
const WEEKLY_UNSUB = "Unsubscribe";

/** The weekly email's Hevini line: the member's code, or what Pro gets a free member. */
function heviniWeekly(doc: Doc, d: Pick<HeviniData, "member" | "heviniOpen"> & { appUrl: string }) {
  if (d.member) {
    doc.pLink(`Your member price at Hevini: ${d.member.code} takes $${M.amount} off every order of $${M.minOrder}+. `, d.member.href, "Shop hevini.com", ".");
  } else if (d.heviniOpen) {
    doc.p(`Pro members get ${MEMBER_PERK_LINE}.`, { muted: true, small: true });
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

function dueSubject(due: RacketHealth[]) {
  const overdue = due.filter((r) => r.status === "overdue");
  if (due.length > 1) return overdue.length ? `${due.length} rackets need fresh strings` : `${due.length} rackets are due a restring soon`;
  const r = due[0];
  if (r.status === "overdue") return `${r.name} is ${r.label.toLowerCase()}`;
  if (r.daysLeft === 0) return `${r.name} is due a restring today`;
  return `${r.name} is ${r.label.toLowerCase().replace(/^due /, "due a restring ")}`;
}

export function playerWeekly(d: PlayerWeeklyData): Rendered {
  const anyOverdue = d.due.some((r) => r.status === "overdue");
  const book = d.stringer?.slug ? { href: `${d.appUrl}/shops/${d.stringer.slug}`, label: `Book ${d.stringer.name}` } : { href: `${d.appUrl}/bag`, label: "Book a restring" };
  const doc = new Doc()
    .eyebrow("Your week in strings", anyOverdue ? L.C.red : L.C.grass)
    .headline(anyOverdue ? "Time for fresh strings." : "A restring is coming up.")
    .p(
      `${hi(d.firstName)} ${
        d.due.length === 1
          ? `${d.due[0].name} ${d.due[0].status === "overdue" ? "is past its best" : "is nearly due"}.`
          : `${d.due.length} of your rackets ${anyOverdue ? "need" : "are nearly due"} a restring.`
      } Book it in now and you'll have it back for your next match.`,
    )
    .rackets(d.rackets)
    .button(book.href, book.label)
    .note(tipFor(d.weekKey), "grass", "Tip of the week:")
    .pLink("Strung it already? ", `${d.appUrl}/bag`, "Log it in 10IS", " and the clock starts again.");
  heviniWeekly(doc, d);
  return doc.signoff().render(d, {
    subject: dueSubject(d.due),
    preheader: `${d.rackets.map((r) => `${r.name}: ${r.label}`).join(" · ")}`,
    tag: d.tag,
    reason: WEEKLY_REASON(),
    unsubscribeLabel: WEEKLY_UNSUB,
  });
}

export interface StringerWeeklyData extends Common, Pick<HeviniData, "member" | "heviniOpen"> {
  tag: string;
  weekKey: string;
  shop: { name: string; slug: string; plan: string };
  week: ShopWeek;
  own: { rackets: RacketHealth[]; due: RacketHealth[] };
}

const money = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: cents % 100 ? 2 : 0 })}`;

export function stringerWeekly(d: StringerWeeklyData): Rendered {
  const w = d.week;
  const doc = new Doc()
    .eyebrow("Your shop this week")
    .headline(`Your week at ${d.shop.name}.`)
    .p(
      `${hi(d.firstName)} ${
        w.waiting > 0
          ? `${w.waiting} booking ${w.waiting === 1 ? "request is" : "requests are"} waiting for you to accept.`
          : w.finished > 0
            ? `${w.finished} ${w.finished === 1 ? "racket" : "rackets"} off the machine in the last seven days. Nice work.`
            : "Here's where the shop stands."
      }`,
    )
    .stats([
      { value: String(w.newBookings), label: "new bookings" },
      { value: String(w.finished), label: "jobs finished" },
      { value: money(w.revenueCents), label: "from finished jobs" },
      { value: String(w.inQueue), label: "in the queue now" },
    ]);
  if (w.customersDue > 0) {
    doc.note(
      `${w.customersDue} of your ${w.customersDue === 1 ? "customer is" : "customers are"} due a restring in the next two weeks. Their reminder gives them a one-tap “book again” with you.`,
      "grass",
      "Coming back to you:",
    );
  }
  doc.button(`${d.appUrl}/shop`, w.waiting ? "Review requests" : "Open my queue");
  if (d.own.due.length) {
    doc.h2("Your own rackets").rackets(d.own.rackets);
  }
  heviniWeekly(doc, d);
  if (w.walkIns === 0) {
    doc.p("Tip: log walk-ins with the customer's email. When the job's ready they get a link to add the racket to 10IS, and their reminder brings them back to you.", {
      muted: true,
      small: true,
    });
  }
  const subject =
    w.waiting > 0
      ? `${w.waiting} booking ${w.waiting === 1 ? "request" : "requests"} waiting · ${d.shop.name}`
      : w.finished > 0
        ? `${d.shop.name}: ${w.finished} ${w.finished === 1 ? "job" : "jobs"} finished this week`
        : w.customersDue > 0
          ? `${w.customersDue} ${w.customersDue === 1 ? "customer" : "customers"} due a restring soon`
          : `Your week at ${d.shop.name}`;
  return doc.signoff("Here's to a full queue,").render(d, {
    subject,
    preheader: `${w.newBookings} new bookings · ${w.finished} finished · ${money(w.revenueCents)} · ${w.inQueue} in the queue`,
    tag: d.tag,
    reason: WEEKLY_REASON(),
    unsubscribeLabel: WEEKLY_UNSUB,
  });
}

// ─── Opening day: the $10 welcome code for people who joined before the shop opened ──

export interface WelcomeCodeData extends Common {
  code: CodeLink;
}

export function welcomeCodeEmail(d: WelcomeCodeData): Rendered {
  const doc = new Doc()
    .eyebrow("hevini.com is open", L.C.red)
    .headline("Your $10 is ready.")
    .p(
      `${hi(d.firstName)} you joined 10IS before Hevini's shop opened, and we promised you a code for the day it did. Today's the day: tennis clothing and rackets from the team behind 10IS.`,
    );
  doc.discount({
    eyebrow: "hevini.com · just for you",
    title: `$${W.amount} off your first order`,
    code: d.code.code,
    href: d.code.href,
    lead: "It's yours alone. Tap the button and it's applied at checkout.",
    fine: `One use, on an order of $${W.minOrder} or more.`,
  });
  memberUpsell(doc, d.appUrl);
  return doc.signoff().render(d, {
    subject: `hevini.com is open: here's your $${W.amount}`,
    preheader: `${d.code.code} takes $${W.amount} off your first hevini.com order of $${W.minOrder}+.`,
    tag: "hevini.com",
    reason: "You're getting this because you joined 10IS and asked for tips and offers.",
  });
}

// ─── Member code (transactional: part of a paid plan) ───────────────────────

export interface MemberCodeData extends Common {
  plan: string;
  member: CodeLink;
  /** A yearly replacement for a code they already had. */
  renewal: boolean;
}

export function memberCodeEmail(d: MemberCodeData): Rendered {
  const doc = new Doc()
    .eyebrow(`10IS ${d.plan} · Hevini member price`, L.C.red)
    .headline(d.renewal ? "Your new Hevini member code." : "Member pricing at Hevini, switched on.")
    .p(
      d.renewal
        ? `${hi(d.firstName)} member codes are refreshed once a year, so here's your new one. The old code has stopped working.`
        : `${hi(d.firstName)} thanks for being a 10IS ${d.plan} member. It comes with member pricing at hevini.com, Hevini's own shop for tennis clothing and rackets.`,
    );
  memberBlock(doc, d.member, "Tennis clothing and rackets at hevini.com. Tap the button and the code is applied at checkout.");
  doc
    .steps([
      { title: "Every order, not just the first", body: `Use it on any order of $${M.minOrder} or more. Up to ${M.usesPerCode} orders a year.` },
      { title: "Only while you're a member", body: "If your plan ends, the code stops working. Come back and you get a new one." },
      { title: "Always in your account", body: "Account → Plan & billing shows your code and whether it's active." },
    ])
    .button(`${d.appUrl}/account?tab=plan`, "See it in my account", { outline: true })
    .p("One promise: Hevini never gets special treatment inside 10IS. Your string pick and the where-to-buy list never favour Hevini, and if Hevini ever appears there it says “our own shop”.", { muted: true, small: true });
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

export function reminderEmail(d: ReminderData, subject: string): Rendered {
  return new Doc()
    .eyebrow("Restring reminder", L.C.red)
    .headline(d.due.length === 1 ? `${d.due[0].name} is due fresh strings.` : "Your strings are due.")
    .p(`${hi(d.firstName)} here's where your strings stand:`)
    .rackets(d.due)
    .p("Fresh strings keep your feel consistent and protect your arm. When it's done, log it in 10IS and the clock starts again.")
    .button(`${d.appUrl}/bag`, "Open my bag")
    .signoff()
    .render(d, {
      subject,
      preheader: d.due.map((r) => `${r.name}: ${r.label}`).join(" · "),
      reason: "You're getting this because restring reminders are on. One email per set of strings.",
      unsubscribeLabel: "Turn off reminder emails",
    });
}

// ─── Booking updates (transactional) ────────────────────────────────────────

export function bookingEmail(
  d: Common,
  o: { subject: string; eyebrow: string; headline: string; lines: string[]; button: { href: string; label: string } },
): Rendered {
  const doc = new Doc().eyebrow(o.eyebrow).headline(o.headline);
  for (const l of o.lines) doc.p(l);
  return doc.button(o.button.href, o.button.label).signoff().render(d, {
    subject: o.subject,
    preheader: o.lines[0] ?? o.headline,
    reason: "You're getting this because of a restring booked through 10IS.",
  });
}

// ─── Your stringer joined (transactional) ───────────────────────────────────

export function stringerJoined(d: Common & { shop: { name: string; slug: string; city: string | null } }): Rendered {
  const book = `${d.appUrl}/shops/${d.shop.slug}?book=1`;
  return new Doc()
    .eyebrow("Your invite worked")
    .headline(`${d.shop.name} is on 10IS.`)
    .p(
      `You invited them, and they've opened their shop${d.shop.city ? ` in ${d.shop.city}` : ""}. They're in your stringers now, so your next restring is two taps: pick a day, drop it off, and watch it go from queue to ready.`,
    )
    .button(book, `Book ${d.shop.name}`)
    .p("Thanks for bringing them on. Every stringer who joins makes 10IS better for the players around you.", { muted: true, small: true })
    .signoff()
    .render(d, {
      subject: `${d.shop.name} joined 10IS. You can book them now`,
      preheader: `You invited ${d.shop.name}. Your next restring is two taps.`,
      reason: "You're getting this because you invited this stringer to 10IS.",
    });
}
