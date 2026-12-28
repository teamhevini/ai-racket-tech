import { DEFAULT_LOCALE, intlTag, isLocale, type Locale } from "@shared/locales";
import type { RacketHealth } from "./context";

/**
 * Every word 10IS emails say, in each language the app speaks (shared/locales.ts).
 *
 * English is the source and must stay word-for-word what the emails said before
 * translation, so existing tests and inboxes see no change. The others are
 * translations of it: German "du", Spanish "tú", French "vous". Stringing words:
 * German Bespanner/Bespannung/Saite, French cordeur/cordage/recordage, Spanish
 * encordador/encordado/cordaje.
 *
 * The language never goes into a ledger key, an idempotency key or a send
 * condition: it only changes the words.
 *
 * Stays English on purpose: the hevini.com opening-day code email and the member
 * code email (templates.ts). They describe a US store priced in dollars.
 */

export type { Locale };

/** A user's saved language, or English when it's missing or unknown. */
export const emailLocale = (v: unknown): Locale => (isLocale(v) ? v : DEFAULT_LOCALE);

/**
 * Best guess at a language from a country, for people with no 10IS account yet
 * (a walk-in customer gets the language of the shop's country). English elsewhere.
 */
export function localeForCountry(country: string | null | undefined): Locale {
  const c = (country ?? "").trim().toUpperCase();
  if (["DE", "AT", "CH", "LI"].includes(c)) return "de";
  if (["FR", "BE", "LU", "MC"].includes(c)) return "fr";
  if (["ES", "MX", "AR", "CO", "CL", "PE", "UY", "PY", "BO", "EC", "VE", "CR", "PA", "GT", "HN", "SV", "NI", "DO", "CU"].includes(c)) return "es";
  return "en";
}

/** Whole US dollars for hevini.com, a US store: "$20" in English, "20 $" / "20 US$" elsewhere, so nobody mistakes it for euros. */
export function usd(amount: number, locale: Locale): string {
  if (locale === "en") return `$${amount}`;
  return new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
}

/** A shop's money in its own currency (null = USD), written the way the reader's language writes it. */
export function money(cents: number, opts: { currency?: string | null; locale?: Locale; country?: string | null } = {}): string {
  const currency = (opts.currency || "USD").toUpperCase();
  const locale = opts.locale ?? "en";
  const frac = cents % 100 ? 2 : 0;
  // Exactly what the weekly email always showed for US shops.
  if (currency === "USD" && locale === "en") return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: frac })}`;
  const tag = intlTag(locale, opts.country);
  try {
    return new Intl.NumberFormat(tag, { style: "currency", currency, minimumFractionDigits: frac, maximumFractionDigits: frac }).format(cents / 100);
  } catch {
    return new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: frac, maximumFractionDigits: frac }).format(cents / 100);
  }
}

/** A date in the reader's language, in the email time zone. */
export function formatDate(d: Date, locale: Locale, timeZone: string, o: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, { timeZone, ...o }).format(d);
}

/** "Sunday" .. "Saturday" in the reader's language (0 = Sunday). */
function weekdayName(day: number, locale: Locale) {
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + day)));
}

/** A racket's string-life label in the reader's language. English keeps the label it was given. */
export function racketLabel(r: Pick<RacketHealth, "label" | "status" | "daysLeft" | "freshness">, locale: Locale): string {
  if (locale === "en") return r.label;
  const s = STRINGS[locale].racket;
  if (r.status === "never" || r.daysLeft === null) return s.none;
  if (r.status === "fresh") return s.left(Math.round(r.freshness * 100));
  return s.days(r.daysLeft);
}

const DAYS_EN = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

type Step = { title: string; body: string };
type Due = RacketHealth;

// ─── English (the source) ───────────────────────────────────────────────────

const en = {
  lang: "en",
  hi: (name: string | null) => (name ? `Hi ${name},` : "Hi,"),
  layout: {
    emailSettings: "Email settings",
    madeBy: "10IS is made by Hevini Sporting",
  },
  signoff: { default: "See you on court,", team: "The 10IS team", reply: "just hit reply, it comes straight to us" },
  unsubscribe: "Unsubscribe",
  discount: { button: "Shop with my code", yourCode: "Your code", shopWithIt: "Shop with it applied" },
  racket: {
    none: "No restring logged",
    left: (pct: number) => `${pct}% left`,
    days: (d: number) => (d < -1 ? `${Math.abs(d)} days overdue` : d === -1 ? "1 day overdue" : d === 0 ? "Due today" : d === 1 ? "Due tomorrow" : `Due in ${d} days`),
  },
  hevini: {
    usPlayer: "We're Hevini, the team behind 10IS. We also make tennis clothing and sell rackets at hevini.com.",
    usStringer: "We're Hevini, the team behind 10IS. Rackets and court clothing at hevini.com.",
    memberLead: (us: string) => `${us} Your membership comes with member pricing there. Here's your code:`,
    memberEyebrow: "hevini.com · member price",
    memberTitle: (off: string, min: string) => `${off} off every order of ${min}+`,
    memberFine: (min: string) => `Every order of ${min} or more, for as long as you're a member. It's yours alone: one code per member, and it stops working if your plan ends.`,
    welcomeEyebrow: "hevini.com · just for you",
    welcomeTitle: (off: string) => `${off} off your first order`,
    welcomeLead: (us: string) => `${us} Here's a code that's yours alone:`,
    welcomeFine: (min: string) => `One use, on an order of ${min} or more. The button applies it for you.`,
    codeComing: (us: string, off: string, min: string) => `${us} The shop opens soon, and you get ${off} off your first order of ${min}+. Your own code arrives by email the day it opens.`,
    codeComingLabel: "hevini.com:",
    perkLine: (off: string, min: string) => `${off} off every Hevini order of ${min} or more, for as long as you're a member`,
    upsell: (perk: string) => `Pro and Club members get ${perk}. `,
    seePro: "See Pro",
    remindMember: (code: string, off: string, min: string) => `Your member code ${code} takes ${off} off every order of ${min}+ at `,
    remindWelcome: (code: string, off: string, min: string) => `Still got your Hevini code? ${code} takes ${off} off a first order of ${min}+ at `,
    preMember: (base: string, off: string, min: string) => `${base}, plus your Hevini member code: ${off} off every order of ${min}+.`,
    preCode: (base: string, off: string) => `${base}, plus ${off} off your first hevini.com order with your own code.`,
    weeklyMember: (code: string, off: string, min: string) => `Your member price at Hevini: ${code} takes ${off} off every order of ${min}+. `,
    weeklyShop: "Shop hevini.com",
    weeklyUpsell: (perk: string) => `Pro members get ${perk}.`,
  },
  welcome: {
    reason: (joined: string) => `You're getting this because you joined 10IS on ${joined} and asked for tips. It's one of four short welcome emails.`,
    tag: "Welcome",
    tagOf: (n: number) => `Welcome · ${n} of 4`,
    done: "That's the welcome done. See you on court,",
    doneStringer: "That's the welcome done. Here's to a full queue,",
    fullQueue: "Here's to a full queue,",
  },
  playerWelcome: {
    eyebrow: "Welcome to 10IS",
    headline: "Fresh strings, every time you play.",
    thanks: (hi: string) => `${hi} thanks for joining.`,
    intro:
      "10IS keeps track of what's in your racket and tells you when it's time for a restring: before the ball starts flying long and your arm starts complaining. Three things get you set up:",
    steps: [
      { title: "Add your racket", body: "Frame, and how many hours a week you play. About a minute." },
      { title: "Log your last restring", body: "A rough date and the string is plenty. That starts the clock." },
      { title: "Turn on reminders", body: "One email per set of strings, when they're past their best." },
    ] as Step[],
    button: "Add my racket",
    subject: (name: string | null) => (name ? `Welcome to 10IS, ${name}` : "Welcome to 10IS"),
    preBase: "Set up your bag in two minutes",
    pre: "Set up your bag in two minutes and we'll tell you when your strings are done.",
  },
  playerAddRacket: {
    eyebrow: "Your bag",
    headline: "Which racket are you playing?",
    lead: (hi: string) => `${hi} 10IS starts working once it knows your frame.`,
    body: "Add it with how often you play, and we'll work out how long your strings should last. Two rackets in the bag? Add both: the free plan holds three.",
    note: "Polyester goes dead after about 20 hours of play, even if it never breaks. Multifilament and gut last roughly twice that. That's why the hours you play matter more than the date.",
    noteLabel: "Stringer's rule of thumb:",
    button: "Add my racket",
    subject: "Which racket are you playing?",
    pre: "Add it to 10IS in a minute and we'll keep an eye on the strings.",
  },
  playerReminders: {
    eyebrow: "Restring reminders",
    headline: "When did you last restring?",
    lead: (hi: string) => `${hi} this is the bit that makes 10IS useful. Once we know when your racket was last strung, we can tell you when it's done.`,
    steps: [
      { title: "Add your racket", body: "So we know the frame and how much you play." },
      { title: "Log your last restring", body: "Not sure of the date? A best guess beats guessing at the court." },
      { title: "Turn on reminder emails", body: "One email per set of strings, the day they're due." },
    ] as Step[],
    addRacket: "Add my racket",
    turnOn: "Turn on reminders",
    logRestring: "Log my last restring",
    calendar: "Prefer your calendar? Open any racket and tap “Add to calendar” for a reminder on the exact day.",
    subject: "When did you last restring?",
    pre: "Log it once and 10IS tells you when the strings are done.",
  },
  playerStringer: {
    eyebrow: "Your stringer",
    headline: "Your stringer, two taps away.",
    lead: (hi: string) => `${hi} last tip from us, promise.`,
    body: "Save your stringer in 10IS. When a reminder lands, you book them from it, follow the job live (“on the machine”, “ready for pickup”), and the new setup goes straight into your racket's history.",
    invite: "Stringer not on 10IS yet? Send them an invite from the app. It's free for shops.",
    book: "Book a restring",
    find: "Find my stringer",
    subjectBook: "Book your next restring in two taps",
    subjectFind: "Your stringer, two taps away",
    pre: "Save your stringer once and booking the next restring takes seconds.",
  },
  stringerWelcome: {
    eyebrow: "Welcome to 10IS for stringers",
    headline: "Your stringing bench, online.",
    thanks: (hi: string) => `${hi} thanks for bringing your shop to 10IS.`,
    intro:
      "Players book you in the app and see live status, so they don't need to text you to ask if it's ready. Every job lands in their racket's history, and when those strings are due, their reminder sends them straight back to you.",
    steps: [
      { title: "Set up your shop page", body: "Prices, turnaround and hours. Five minutes." },
      { title: "Share your booking link", body: "On Instagram, Google and the sign on your counter." },
      { title: "Log your walk-ins", body: "Customers get a link to add their racket to 10IS, then come back to you when it's due." },
    ] as Step[],
    open: "Open my shop",
    setUp: "Set up my shop",
    subject: (name: string | null) => (name ? `Welcome to 10IS, ${name}. Let's fill your queue` : "Welcome to 10IS. Let's fill your queue"),
    preBase: "Your shop page, booking link and walk-ins",
    pre: "Your shop page, booking link and walk-ins, in three steps.",
  },
  stringerShareLink: {
    noShopEyebrow: "Your shop page",
    noShopHeadline: "Your shop page takes five minutes.",
    noShopLead: (hi: string) => `${hi} players can't book you until your shop page is up.`,
    noShopBody: "Add your labour price, rush fee, turnaround and opening hours. That's it. You can take bookings straight away, and walk-ins are always unlimited and free.",
    setUp: "Set up my shop",
    noShopSubject: "Your shop page takes five minutes",
    noShopPre: "Prices, turnaround, hours. Then players can book you.",
    eyebrow: "Your booking link",
    headline: "Put your booking link where players look.",
    lead: (hi: string, shop: string) => `${hi} ${shop} is live on 10IS. Now let your players know.`,
    linkLabel: "Your booking link: ",
    steps: [
      { title: "Instagram bio and stories", body: "Players tap it, then pick a string and a drop-off time." },
      { title: "Google Business profile", body: "Add it as your booking link so search sends people straight to you." },
      { title: "A card on the counter", body: "“Book your next restring at…” with your link underneath." },
    ] as Step[],
    button: "See my shop page",
    subject: "Put your booking link where players look",
    pre: (shop: string) => `${shop} is live. Here's where to share it.`,
  },
  stringerWalkIns: {
    eyebrow: "Walk-ins",
    headline: "Turn walk-ins into regulars.",
    lead: (hi: string) => `${hi} most of your work still walks through the door. 10IS can bring those players back too.`,
    steps: [
      { title: "Log the walk-in", body: "From your job queue: name, racket, string and tension. Add their email." },
      { title: "They get a “ready” email", body: "With a private link to add the racket to their own 10IS bag." },
      { title: "Their reminder sends them back", body: "When the strings are due, they rebook you in one tap." },
    ] as Step[],
    note: "Walk-ins are unlimited on every plan, and they never count towards your booking allowance.",
    log: "Log a walk-in",
    setUp: "Set up my shop",
    subject: "Turn walk-ins into regulars",
    pre: "Log a walk-in with their email and their next reminder brings them back to you.",
  },
  stringerOwnBag: {
    eyebrow: "One more thing",
    headline: "You string everyone else's. Who strings yours?",
    lead: (hi: string) => `${hi} the cobbler's children have no shoes, and the stringer's racket has last spring's poly in it.`,
    body: "Add your own rackets to your 10IS bag and turn on reminders. Same clock your customers get, so you know exactly what they see.",
    steps: [
      { title: "Add your racket", body: "Frame and hours a week." },
      { title: "Log your last restring", body: "Be honest." },
      { title: "Turn on reminder emails", body: "One per set of strings." },
    ] as Step[],
    button: "Open my bag",
    subject: "You string everyone else's. Who strings yours?",
    pre: "Put your own rackets on the same reminder clock your customers get.",
  },
  weekly: {
    reason: (day: number) =>
      `You're getting this because you asked for 10IS tips and the weekly string check. It comes on ${DAYS_EN[day]}, and only when there's something worth saying.`,
    tag: (date: string) => `Weekly · ${date}`,
    tipLabel: "Tip of the week:",
    tips: [
      "Strings lose tension from the moment they're strung, played or not. A racket that sat in the bag all month isn't fresh.",
      "Breaking strings in under ten hours? Try a thicker gauge (16 instead of 17) before you change the string itself.",
      "Heat kills tension. Don't leave your bag in the car on a hot day.",
      "Sore arm? Drop 2 to 4 lb, or try a multifilament cross. Stiff poly at high tension is the usual suspect.",
      "The old stringer's rule: restring as many times a year as you play a week. Three times a week means three restrings a year, at least.",
      "When your mains stop snapping back into place after a shot, the poly has gone dead. Time for a fresh set.",
      "Hybrid setup: poly mains for spin and control, a soft multi or gut cross for comfort.",
      "New strings feel tight for the first hour. Judge a new setup after a full session, not ten minutes.",
    ],
  },
  playerWeekly: {
    eyebrow: "Your week in strings",
    headlineOverdue: "Time for fresh strings.",
    headlineSoon: "A restring is coming up.",
    status: (hi: string, due: Due[], anyOverdue: boolean) =>
      `${hi} ${
        due.length === 1
          ? `${due[0].name} ${due[0].status === "overdue" ? "is past its best" : "is nearly due"}.`
          : `${due.length} of your rackets ${anyOverdue ? "need" : "are nearly due"} a restring.`
      } Book ${due.length === 1 ? "it" : "them"} in now and you'll have ${due.length === 1 ? "it" : "them"} back for your next match.`,
    bookShop: (name: string) => `Book ${name}`,
    book: "Book a restring",
    strungBefore: "Strung it already? ",
    strungLink: "Log it in 10IS",
    strungAfter: " and the clock starts again.",
    subject: (due: Due[]) => {
      const overdue = due.filter((r) => r.status === "overdue");
      if (due.length > 1) return overdue.length ? `${due.length} rackets need fresh strings` : `${due.length} rackets are due a restring soon`;
      const r = due[0];
      if (r.status === "overdue") return `${r.name} is ${r.label.toLowerCase()}`;
      if (r.daysLeft === 0) return `${r.name} is due a restring today`;
      return `${r.name} is ${r.label.toLowerCase().replace(/^due /, "due a restring ")}`;
    },
  },
  stringerWeekly: {
    eyebrow: "Your shop this week",
    headline: (shop: string) => `Your week at ${shop}.`,
    waiting: (n: number) => `${n} booking ${n === 1 ? "request is" : "requests are"} waiting for you to accept.`,
    finished: (n: number) => `${n} ${n === 1 ? "racket" : "rackets"} off the machine in the last seven days.`,
    stands: "Here's where the shop stands.",
    statNew: "new bookings",
    statFinished: "jobs finished",
    statRevenue: "from finished jobs",
    statQueue: "in the queue now",
    customersDue: (n: number) =>
      `${n} of your ${n === 1 ? "customer is" : "customers are"} due a restring in the next two weeks. Their reminder gives them a one-tap “book again” with you.`,
    customersDueLabel: "Coming back to you:",
    review: "Review requests",
    openQueue: "Open my queue",
    ownRackets: "Your own rackets",
    walkInTip: "Tip: log walk-ins with the customer's email. When the job's ready they get a link to add the racket to 10IS, and their reminder brings them back to you.",
    subjectWaiting: (n: number, shop: string) => `${n} booking ${n === 1 ? "request" : "requests"} waiting · ${shop}`,
    subjectFinished: (n: number, shop: string) => `${shop}: ${n} ${n === 1 ? "job" : "jobs"} finished this week`,
    subjectDue: (n: number) => `${n} ${n === 1 ? "customer" : "customers"} due a restring soon`,
    subjectWeek: (shop: string) => `Your week at ${shop}`,
    pre: (b: number, f: number, rev: string, q: number) => `${b} new bookings · ${f} finished · ${rev} · ${q} in the queue`,
  },
  reminder: {
    subjectOne: (name: string) => `Time to restring ${name}`,
    subjectMany: (n: number) => `${n} rackets are due a restring`,
    eyebrow: "Restring reminder",
    headlineOne: (name: string) => `${name} is due fresh strings.`,
    headlineMany: "Your strings are due.",
    lead: (hi: string) => `${hi} here's where your strings stand:`,
    body: "Fresh strings keep your feel consistent and protect your arm. When it's done, log it in 10IS and the clock starts again.",
    button: "Open my bag",
    reason: "You're getting this because restring reminders are on. One email per set of strings.",
    unsub: "Turn off reminder emails",
  },
  remindersOn: {
    eyebrow: "Restring reminders",
    // "My racket" reads as "your racket", anything else as "your Pure Aero".
    subject: (racket: string) => `When did you last restring your ${racket.replace(/^(my|the)\s+/i, "")}?`,
    pre: "Pick the closest answer and we'll email you when it's due.",
    lead: (hi: string, racket: string) =>
      `${hi} you saved your ${racket.replace(/^(my|the)\s+/i, "")} in 10IS, but your reminder emails are still off. That was our mistake: we never asked for this date when you saved it.`,
    body: "Open your bag, pick the closest answer (a guess is fine) and tap “Email me when it's due”. We'll work out the day from how much you play, and send one email per set of strings.",
    reason: "You're getting this because you joined 10IS and asked to hear from us.",
  },
  booking: {
    reason: "You're getting this because of a restring booked through 10IS.",
    status: {
      requested: "Requested",
      accepted: "Confirmed",
      in_progress: "On the machine",
      ready: "Ready for pickup",
      collected: "Collected",
      cancelled: "Canceled",
      declined: "Declined",
    } as Record<string, string>,
    eyebrowReady: "Ready for pickup",
    eyebrowAccepted: "Booking confirmed",
    eyebrowUpdate: "Booking update",
    lineReady: (racket: string, shop: string) => `${racket} is strung and ready for pickup at ${shop}.`,
    lineQueued: (racket: string, shop: string) => `${shop} has your ${racket} in the queue.`,
    lineAccepted: (racket: string, shop: string) => `${shop} confirmed your restring for ${racket}.`,
    lineDeclined: (shop: string) => `${shop} can't take this restring. Book another stringer in 10IS.`,
    headlineReady: "Your racket is ready.",
    headlineQueued: "Your racket is in the queue.",
    headlineAccepted: "You're booked in.",
    headlineDeclined: "This one didn't work out.",
    walkInLine: (shop: string) => `Add it to 10IS (free) and you'll get a reminder when these strings are past their best, with one tap to book ${shop} again.`,
    addRacket: "Add my racket to 10IS",
    findAnother: "Find another stringer",
    track: "Track it in 10IS",
  },
  pickup: {
    subject: (racket: string, shop: string) => `Your ${racket} is waiting at ${shop}`,
    eyebrow: "Ready for pickup",
    headline: "Your racket is still waiting.",
    line: (shop: string, racket: string, days: number, where: string) =>
      `${shop} finished your ${racket} ${days} days ago and it's ready to collect${where ? ` at ${where}` : ""}.`,
    hours: (h: string) => `Opening hours: ${h}.`,
    call: (phone: string) => `Can't make it? Call them on ${phone}.`,
    button: "See my booking",
  },
  stringerJoined: {
    eyebrow: "Your invite worked",
    headline: (shop: string) => `${shop} is on 10IS.`,
    body: (city: string | null) =>
      `You invited them, and they've opened their shop${city ? ` in ${city}` : ""}. They're in your stringers now: pick a day, drop it off, and watch it go from queue to ready.`,
    book: (shop: string) => `Book ${shop}`,
    thanks: "Thanks for bringing them on.",
    subject: (shop: string) => `${shop} joined 10IS. You can book them now`,
    pre: (shop: string) => `You invited ${shop}. Your next restring is two taps.`,
    reason: "You're getting this because you invited this stringer to 10IS.",
  },
  password: {
    subjectReset: "Reset your 10IS password",
    subjectSet: "Set your 10IS password",
    actionReset: "reset your 10IS password",
    actionSet: "set a password for your 10IS account",
    textLine: (action: string) => `Use this link to ${action}. It works once, for 1 hour:`,
    htmlLine: (action: string) => `Use the button below to ${action}. It works once, for 1 hour.`,
    button: "Choose a new password",
    ignore: "If you didn't ask for this, you can ignore this email; your password won't change.",
  },
};

export type EmailStrings = typeof en;

// ─── Español (tú) ───────────────────────────────────────────────────────────

const es: EmailStrings = {
  lang: "es",
  hi: (name) => (name ? `Hola, ${name},` : "Hola,"),
  layout: { emailSettings: "Ajustes de email", madeBy: "10IS es de Hevini Sporting" },
  signoff: { default: "Nos vemos en la pista,", team: "El equipo de 10IS", reply: "responde a este email y nos llega directamente" },
  unsubscribe: "Darme de baja",
  discount: { button: "Comprar con mi código", yourCode: "Tu código", shopWithIt: "Compra con el código aplicado" },
  racket: {
    none: "Sin encordado registrado",
    left: (pct) => `Queda un ${pct} %`,
    days: (d) => (d < -1 ? `${Math.abs(d)} días de retraso` : d === -1 ? "1 día de retraso" : d === 0 ? "Toca hoy" : d === 1 ? "Toca mañana" : `Toca en ${d} días`),
  },
  hevini: {
    usPlayer: "Somos Hevini, el equipo detrás de 10IS. También hacemos ropa de tenis y vendemos raquetas en hevini.com.",
    usStringer: "Somos Hevini, el equipo detrás de 10IS. Raquetas y ropa de pista en hevini.com.",
    memberLead: (us) => `${us} Tu suscripción incluye precio de miembro allí. Este es tu código:`,
    memberEyebrow: "hevini.com · precio de miembro",
    memberTitle: (off, min) => `${off} de descuento en cada pedido desde ${min}`,
    memberFine: (min) => `En cada pedido desde ${min}, mientras seas miembro. Es solo tuyo: un código por miembro, y deja de funcionar si termina tu plan.`,
    welcomeEyebrow: "hevini.com · solo para ti",
    welcomeTitle: (off) => `${off} de descuento en tu primer pedido`,
    welcomeLead: (us) => `${us} Aquí tienes un código que es solo tuyo:`,
    welcomeFine: (min) => `Un solo uso, en un pedido desde ${min}. El botón lo aplica por ti.`,
    codeComing: (us, off, min) => `${us} La tienda abre pronto y tendrás ${off} de descuento en tu primer pedido desde ${min}. Tu código te llegará por email el día que abra.`,
    codeComingLabel: "hevini.com:",
    perkLine: (off, min) => `${off} de descuento en cada pedido de Hevini desde ${min}, mientras sean miembros`,
    upsell: (perk) => `Los miembros Pro y Club tienen ${perk}. `,
    seePro: "Ver Pro",
    remindMember: (code, off, min) => `Tu código de miembro ${code} descuenta ${off} en cada pedido desde ${min} en `,
    remindWelcome: (code, off, min) => `¿Aún tienes tu código de Hevini? ${code} descuenta ${off} en un primer pedido desde ${min} en `,
    preMember: (base, off, min) => `${base}, y tu código de miembro de Hevini: ${off} de descuento en cada pedido desde ${min}.`,
    preCode: (base, off) => `${base}, y ${off} de descuento en tu primer pedido en hevini.com con tu propio código.`,
    weeklyMember: (code, off, min) => `Tu precio de miembro en Hevini: ${code} descuenta ${off} en cada pedido desde ${min}. `,
    weeklyShop: "Comprar en hevini.com",
    weeklyUpsell: (perk) => `Los miembros Pro tienen ${perk}.`,
  },
  welcome: {
    reason: (joined) => `Te llega porque te uniste a 10IS el ${joined} y pediste consejos. Es uno de cuatro emails cortos de bienvenida.`,
    tag: "Bienvenida",
    tagOf: (n) => `Bienvenida · ${n} de 4`,
    done: "Hasta aquí la bienvenida. Nos vemos en la pista,",
    doneStringer: "Hasta aquí la bienvenida. ¡Por una cola llena!",
    fullQueue: "¡Por una cola llena!",
  },
  playerWelcome: {
    eyebrow: "Bienvenido a 10IS",
    headline: "Cuerdas frescas cada vez que juegas.",
    thanks: (hi) => `${hi} gracias por unirte.`,
    intro:
      "10IS lleva la cuenta de lo que tiene tu raqueta y te avisa cuando toca encordar: antes de que la bola empiece a irse larga y el brazo empiece a quejarse. Con tres cosas lo tienes listo:",
    steps: [
      { title: "Añade tu raqueta", body: "El modelo y cuántas horas juegas a la semana. Un minuto." },
      { title: "Anota tu último encordado", body: "Una fecha aproximada y el cordaje bastan. Así empieza a contar." },
      { title: "Activa los recordatorios", body: "Un email por encordado, cuando el cordaje ya no está en su mejor momento." },
    ],
    button: "Añadir mi raqueta",
    subject: (name) => (name ? `Bienvenido a 10IS, ${name}` : "Bienvenido a 10IS"),
    preBase: "Prepara tu bolsa en dos minutos",
    pre: "Prepara tu bolsa en dos minutos y te avisamos cuando tu cordaje esté gastado.",
  },
  playerAddRacket: {
    eyebrow: "Tu bolsa",
    headline: "¿Con qué raqueta juegas?",
    lead: (hi) => `${hi} 10IS empieza a funcionar cuando conoce tu raqueta.`,
    body: "Añádela con lo que juegas y calculamos cuánto debería durar tu cordaje. ¿Dos raquetas en la bolsa? Añade las dos: el plan gratuito admite tres.",
    note: "El poliéster se queda muerto tras unas 20 horas de juego, aunque no se rompa. El multifilamento y la tripa duran más o menos el doble. Por eso las horas que juegas importan más que la fecha.",
    noteLabel: "La regla del encordador:",
    button: "Añadir mi raqueta",
    subject: "¿Con qué raqueta juegas?",
    pre: "Añádela a 10IS en un minuto y vigilamos el cordaje por ti.",
  },
  playerReminders: {
    eyebrow: "Recordatorios de encordado",
    headline: "¿Cuándo encordaste por última vez?",
    lead: (hi) => `${hi} esto es lo que hace útil a 10IS. Cuando sabemos cuándo se encordó tu raqueta, podemos avisarte cuando el cordaje esté gastado.`,
    steps: [
      { title: "Añade tu raqueta", body: "Así sabemos el modelo y cuánto juegas." },
      { title: "Anota tu último encordado", body: "¿No sabes la fecha? Una estimación es mejor que adivinar en la pista." },
      { title: "Activa los emails de recordatorio", body: "Un email por encordado, el día que toca." },
    ],
    addRacket: "Añadir mi raqueta",
    turnOn: "Activar recordatorios",
    logRestring: "Anotar mi último encordado",
    calendar: "¿Prefieres tu calendario? Abre cualquier raqueta y toca “Añadir al calendario” para tener un aviso el día exacto.",
    subject: "¿Cuándo encordaste por última vez?",
    pre: "Anótalo una vez y 10IS te avisa cuando el cordaje esté gastado.",
  },
  playerStringer: {
    eyebrow: "Tu encordador",
    headline: "Tu encordador, a dos toques.",
    lead: (hi) => `${hi} último consejo, prometido.`,
    body: "Guarda a tu encordador en 10IS. Cuando llegue un recordatorio, lo reservas desde ahí, sigues el trabajo en directo (“en la máquina”, “listo para recoger”) y el nuevo encordado queda en el historial de tu raqueta.",
    invite: "¿Tu encordador aún no está en 10IS? Invítalo desde la app. Es gratis para las tiendas.",
    book: "Reservar un encordado",
    find: "Encontrar a mi encordador",
    subjectBook: "Reserva tu próximo encordado en dos toques",
    subjectFind: "Tu encordador, a dos toques",
    pre: "Guarda a tu encordador una vez y reservar el próximo encordado lleva segundos.",
  },
  stringerWelcome: {
    eyebrow: "Bienvenido a 10IS para encordadores",
    headline: "Tu banco de encordado, online.",
    thanks: (hi) => `${hi} gracias por traer tu tienda a 10IS.`,
    intro:
      "Los jugadores te reservan en la app y ven el estado en directo, así no tienen que escribirte para preguntar si ya está. Cada trabajo queda en el historial de su raqueta, y cuando les toca encordar, su recordatorio los manda de vuelta contigo.",
    steps: [
      { title: "Prepara la página de tu tienda", body: "Precios, plazo de entrega y horario. Cinco minutos." },
      { title: "Comparte tu enlace de reservas", body: "En Instagram, en Google y en el cartel del mostrador." },
      { title: "Registra a tus clientes de mostrador", body: "Reciben un enlace para añadir su raqueta a 10IS y vuelven contigo cuando toca." },
    ],
    open: "Abrir mi tienda",
    setUp: "Preparar mi tienda",
    subject: (name) => (name ? `Bienvenido a 10IS, ${name}. Vamos a llenar tu cola` : "Bienvenido a 10IS. Vamos a llenar tu cola"),
    preBase: "La página de tu tienda, tu enlace de reservas y tus clientes de mostrador",
    pre: "La página de tu tienda, tu enlace de reservas y tus clientes de mostrador, en tres pasos.",
  },
  stringerShareLink: {
    noShopEyebrow: "La página de tu tienda",
    noShopHeadline: "La página de tu tienda lleva cinco minutos.",
    noShopLead: (hi) => `${hi} los jugadores no pueden reservarte hasta que tu página esté publicada.`,
    noShopBody: "Añade el precio de la mano de obra, el recargo por urgencia, el plazo y el horario. Nada más. Puedes aceptar reservas enseguida, y los clientes de mostrador son siempre ilimitados y gratis.",
    setUp: "Preparar mi tienda",
    noShopSubject: "La página de tu tienda lleva cinco minutos",
    noShopPre: "Precios, plazo, horario. Y los jugadores ya pueden reservarte.",
    eyebrow: "Tu enlace de reservas",
    headline: "Pon tu enlace de reservas donde miran los jugadores.",
    lead: (hi, shop) => `${hi} ${shop} ya está en 10IS. Ahora cuéntaselo a tus jugadores.`,
    linkLabel: "Tu enlace de reservas: ",
    steps: [
      { title: "Bio e historias de Instagram", body: "Los jugadores lo tocan y eligen cordaje y hora de entrega." },
      { title: "Perfil de Google Business", body: "Añádelo como enlace de reservas y las búsquedas te mandan clientes directamente." },
      { title: "Una tarjeta en el mostrador", body: "“Reserva tu próximo encordado en…” con tu enlace debajo." },
    ],
    button: "Ver la página de mi tienda",
    subject: "Pon tu enlace de reservas donde miran los jugadores",
    pre: (shop) => `${shop} ya está publicada. Aquí tienes dónde compartirla.`,
  },
  stringerWalkIns: {
    eyebrow: "Clientes de mostrador",
    headline: "Convierte a los clientes de paso en habituales.",
    lead: (hi) => `${hi} la mayor parte de tu trabajo sigue entrando por la puerta. 10IS también puede hacer que esos jugadores vuelvan.`,
    steps: [
      { title: "Registra el encargo", body: "Desde tu cola de trabajos: nombre, raqueta, cordaje y tensión. Añade su email." },
      { title: "Reciben un email de “listo”", body: "Con un enlace privado para añadir la raqueta a su bolsa de 10IS." },
      { title: "Su recordatorio los trae de vuelta", body: "Cuando toca encordar, vuelven a reservarte con un toque." },
    ],
    note: "Los clientes de mostrador son ilimitados en todos los planes y nunca cuentan para tu límite de reservas.",
    log: "Registrar un cliente de mostrador",
    setUp: "Preparar mi tienda",
    subject: "Convierte a los clientes de paso en habituales",
    pre: "Registra al cliente con su email y su próximo recordatorio lo trae de vuelta contigo.",
  },
  stringerOwnBag: {
    eyebrow: "Una cosa más",
    headline: "Encuerdas las de todos. ¿Quién encuerda la tuya?",
    lead: (hi) => `${hi} en casa del herrero, cuchillo de palo: y en la raqueta del encordador, el poliéster de la primavera pasada.`,
    body: "Añade tus propias raquetas a tu bolsa de 10IS y activa los recordatorios. El mismo reloj que tienen tus clientes, así sabes exactamente lo que ven.",
    steps: [
      { title: "Añade tu raqueta", body: "Modelo y horas a la semana." },
      { title: "Anota tu último encordado", body: "Con sinceridad." },
      { title: "Activa los emails de recordatorio", body: "Uno por encordado." },
    ],
    button: "Abrir mi bolsa",
    subject: "Encuerdas las de todos. ¿Quién encuerda la tuya?",
    pre: "Pon tus propias raquetas en el mismo reloj de recordatorios que tus clientes.",
  },
  weekly: {
    reason: (day) =>
      `Te llega porque pediste los consejos de 10IS y el repaso semanal del cordaje. Llega cada ${weekdayName(day, "es")}, y solo cuando hay algo que contar.`,
    tag: (date) => `Semanal · ${date}`,
    tipLabel: "Consejo de la semana:",
    tips: [
      "El cordaje pierde tensión desde el momento en que se encuerda, juegues o no. Una raqueta que pasó el mes en la bolsa no está fresca.",
      "¿Rompes cuerdas en menos de diez horas? Prueba un calibre más grueso (1,30 en vez de 1,25 mm) antes de cambiar de cordaje.",
      "El calor mata la tensión. No dejes la bolsa en el coche un día de calor.",
      "¿Te duele el brazo? Baja 1 o 2 kg, o prueba un multifilamento en las cruzadas. El poliéster rígido a mucha tensión suele ser el culpable.",
      "La vieja regla del encordador: encuerda tantas veces al año como días juegas a la semana. Tres veces por semana son tres encordados al año, como mínimo.",
      "Cuando las verticales ya no vuelven a su sitio después de un golpe, el poliéster está muerto. Toca cordaje nuevo.",
      "Encordado híbrido: poliéster en las verticales para efecto y control, y un multifilamento suave o tripa en las cruzadas para comodidad.",
      "El cordaje nuevo se nota duro la primera hora. Juzga un encordado nuevo después de una sesión completa, no a los diez minutos.",
    ],
  },
  playerWeekly: {
    eyebrow: "Tu semana de cordaje",
    headlineOverdue: "Toca cordaje nuevo.",
    headlineSoon: "Se acerca un encordado.",
    status: (hi, due, anyOverdue) =>
      `${hi} ${
        due.length === 1
          ? `${due[0].name} ${due[0].status === "overdue" ? "ya no está en su mejor momento" : "está a punto de tocar"}.`
          : `${due.length} de tus raquetas ${anyOverdue ? "necesitan" : "están a punto de necesitar"} un encordado.`
      } ${due.length === 1 ? "Resérvalo ahora y la tendrás" : "Resérvalo ahora y las tendrás"} de vuelta para tu próximo partido.`,
    bookShop: (name) => `Reservar en ${name}`,
    book: "Reservar un encordado",
    strungBefore: "¿Ya la encordaste? ",
    strungLink: "Anótalo en 10IS",
    strungAfter: " y el reloj vuelve a empezar.",
    subject: (due) => {
      const overdue = due.filter((r) => r.status === "overdue");
      if (due.length > 1) return overdue.length ? `${due.length} raquetas necesitan cordaje nuevo` : `A ${due.length} raquetas les toca encordado pronto`;
      const r = due[0];
      const d = r.daysLeft ?? 0;
      if (r.status === "overdue") return `${r.name} lleva ${Math.abs(d)} ${Math.abs(d) === 1 ? "día" : "días"} de retraso`;
      if (d === 0) return `A ${r.name} le toca encordado hoy`;
      return `A ${r.name} le toca encordado ${d === 1 ? "mañana" : `en ${d} días`}`;
    },
  },
  stringerWeekly: {
    eyebrow: "Tu tienda esta semana",
    headline: (shop) => `Tu semana en ${shop}.`,
    waiting: (n) => (n === 1 ? "Tienes 1 solicitud de reserva esperando que la aceptes." : `Tienes ${n} solicitudes de reserva esperando que las aceptes.`),
    finished: (n) => `${n} ${n === 1 ? "raqueta salió" : "raquetas salieron"} de la máquina en los últimos siete días.`,
    stands: "Así está la tienda.",
    statNew: "reservas nuevas",
    statFinished: "trabajos terminados",
    statRevenue: "de trabajos terminados",
    statQueue: "en cola ahora",
    customersDue: (n) =>
      `${n === 1 ? "A 1 de tus clientes le toca" : `A ${n} de tus clientes les toca`} encordar en las próximas dos semanas. Su recordatorio les da un “reservar otra vez” contigo a un toque.`,
    customersDueLabel: "Vuelven contigo:",
    review: "Revisar solicitudes",
    openQueue: "Abrir mi cola",
    ownRackets: "Tus propias raquetas",
    walkInTip: "Consejo: registra a los clientes de mostrador con su email. Cuando el trabajo esté listo, reciben un enlace para añadir la raqueta a 10IS, y su recordatorio los trae de vuelta contigo.",
    subjectWaiting: (n, shop) => `${n} ${n === 1 ? "solicitud" : "solicitudes"} de reserva esperando · ${shop}`,
    subjectFinished: (n, shop) => `${shop}: ${n} ${n === 1 ? "trabajo terminado" : "trabajos terminados"} esta semana`,
    subjectDue: (n) => (n === 1 ? "A 1 cliente le toca encordar pronto" : `A ${n} clientes les toca encordar pronto`),
    subjectWeek: (shop) => `Tu semana en ${shop}`,
    pre: (b, f, rev, q) => `${b} reservas nuevas · ${f} terminados · ${rev} · ${q} en cola`,
  },
  reminder: {
    subjectOne: (name) => `Toca encordar ${name}`,
    subjectMany: (n) => `A ${n} raquetas les toca encordado`,
    eyebrow: "Recordatorio de encordado",
    headlineOne: (name) => `A ${name} le toca cordaje nuevo.`,
    headlineMany: "Te toca cordaje nuevo.",
    lead: (hi) => `${hi} así está tu cordaje:`,
    body: "Un cordaje fresco mantiene las sensaciones y protege tu brazo. Cuando lo hayas encordado, anótalo en 10IS y el reloj vuelve a empezar.",
    button: "Abrir mi bolsa",
    reason: "Te llega porque tienes activados los recordatorios de encordado. Un email por encordado.",
    unsub: "Desactivar los emails de recordatorio",
  },
  remindersOn: {
    eyebrow: "Recordatorios de encordado",
    subject: (racket) => `¿Cuándo encordaste ${racket} por última vez?`,
    pre: "Elige la respuesta más cercana y te escribiremos cuando toque.",
    lead: (hi, racket) => `${hi} guardaste ${racket} en 10IS, pero tus emails de recordatorio siguen desactivados. Fue un fallo nuestro: nunca te pedimos esta fecha al guardarla.`,
    body: "Abre tu bolsa, elige la respuesta más cercana (vale una aproximada) y pulsa «Avísame cuando toque». Calcularemos el día según cuánto juegas y te enviaremos un email por encordado.",
    reason: "Te llega porque te uniste a 10IS y aceptaste recibir noticias nuestras.",
  },
  booking: {
    reason: "Te llega por un encordado reservado a través de 10IS.",
    status: {
      requested: "Solicitado",
      accepted: "Confirmado",
      in_progress: "En la máquina",
      ready: "Listo para recoger",
      collected: "Recogido",
      cancelled: "Cancelado",
      declined: "Rechazado",
    },
    eyebrowReady: "Listo para recoger",
    eyebrowAccepted: "Reserva confirmada",
    eyebrowUpdate: "Novedades de tu reserva",
    lineReady: (racket, shop) => `${racket} está encordada y lista para recoger en ${shop}.`,
    lineQueued: (racket, shop) => `${shop} tiene tu ${racket} en la cola.`,
    lineAccepted: (racket, shop) => `${shop} ha confirmado el encordado de ${racket}.`,
    lineDeclined: (shop) => `${shop} no puede hacer este encordado. Reserva con otro encordador en 10IS.`,
    headlineReady: "Tu raqueta está lista.",
    headlineQueued: "Tu raqueta está en la cola.",
    headlineAccepted: "Reserva hecha.",
    headlineDeclined: "Esta vez no ha podido ser.",
    walkInLine: (shop) => `Añádela a 10IS (gratis) y te avisaremos cuando este cordaje ya no esté en su mejor momento, con un toque para volver a reservar en ${shop}.`,
    addRacket: "Añadir mi raqueta a 10IS",
    findAnother: "Buscar otro encordador",
    track: "Seguirlo en 10IS",
  },
  pickup: {
    subject: (racket, shop) => `Tu ${racket} te espera en ${shop}`,
    eyebrow: "Listo para recoger",
    headline: "Tu raqueta sigue esperándote.",
    line: (shop, racket, days, where) => `${shop} terminó tu ${racket} hace ${days} días y está lista para recoger${where ? ` en ${where}` : ""}.`,
    hours: (h) => `Horario: ${h}.`,
    call: (phone) => `¿No puedes ir? Llámales al ${phone}.`,
    button: "Ver mi reserva",
  },
  stringerJoined: {
    eyebrow: "Tu invitación ha funcionado",
    headline: (shop) => `${shop} ya está en 10IS.`,
    body: (city) =>
      `Les invitaste y han abierto su tienda${city ? ` en ${city}` : ""}. Ya están entre tus encordadores: elige un día, déjala y mira cómo pasa de la cola a lista.`,
    book: (shop) => `Reservar en ${shop}`,
    thanks: "Gracias por traerlos.",
    subject: (shop) => `${shop} se ha unido a 10IS. Ya puedes reservar`,
    pre: (shop) => `Invitaste a ${shop}. Tu próximo encordado, a dos toques.`,
    reason: "Te llega porque invitaste a este encordador a 10IS.",
  },
  password: {
    subjectReset: "Restablece tu contraseña de 10IS",
    subjectSet: "Crea tu contraseña de 10IS",
    actionReset: "restablecer tu contraseña de 10IS",
    actionSet: "crear una contraseña para tu cuenta de 10IS",
    textLine: (action) => `Usa este enlace para ${action}. Funciona una vez, durante 1 hora:`,
    htmlLine: (action) => `Usa el botón de abajo para ${action}. Funciona una vez, durante 1 hora.`,
    button: "Elegir una contraseña nueva",
    ignore: "Si no lo pediste, puedes ignorar este email; tu contraseña no cambiará.",
  },
};

// ─── Français (vous) ────────────────────────────────────────────────────────

const fr: EmailStrings = {
  lang: "fr",
  hi: (name) => (name ? `Bonjour ${name},` : "Bonjour,"),
  layout: { emailSettings: "Préférences e-mail", madeBy: "10IS est conçu par Hevini Sporting" },
  signoff: { default: "À bientôt sur le court,", team: "L'équipe 10IS", reply: "répondez simplement, ça arrive directement chez nous" },
  unsubscribe: "Se désabonner",
  discount: { button: "Acheter avec mon code", yourCode: "Votre code", shopWithIt: "Achetez avec le code appliqué" },
  racket: {
    none: "Aucun recordage noté",
    left: (pct) => `${pct} % restants`,
    days: (d) => (d < -1 ? `En retard de ${Math.abs(d)} jours` : d === -1 ? "En retard d'1 jour" : d === 0 ? "À recorder aujourd'hui" : d === 1 ? "À recorder demain" : `À recorder dans ${d} jours`),
  },
  hevini: {
    usPlayer: "Nous sommes Hevini, l'équipe derrière 10IS. Nous faisons aussi des vêtements de tennis et vendons des raquettes sur hevini.com.",
    usStringer: "Nous sommes Hevini, l'équipe derrière 10IS. Raquettes et vêtements de court sur hevini.com.",
    memberLead: (us) => `${us} Votre abonnement vous donne le tarif membre là-bas. Voici votre code :`,
    memberEyebrow: "hevini.com · tarif membre",
    memberTitle: (off, min) => `${off} de remise sur chaque commande dès ${min}`,
    memberFine: (min) => `Sur chaque commande dès ${min}, tant que vous êtes membre. Il est à vous seul : un code par membre, et il cesse de fonctionner si votre abonnement prend fin.`,
    welcomeEyebrow: "hevini.com · rien que pour vous",
    welcomeTitle: (off) => `${off} de remise sur votre première commande`,
    welcomeLead: (us) => `${us} Voici un code rien qu'à vous :`,
    welcomeFine: (min) => `Valable une fois, sur une commande dès ${min}. Le bouton l'applique pour vous.`,
    codeComing: (us, off, min) => `${us} La boutique ouvre bientôt, et vous aurez ${off} de remise sur votre première commande dès ${min}. Votre code arrivera par e-mail le jour de l'ouverture.`,
    codeComingLabel: "hevini.com :",
    perkLine: (off, min) => `${off} de remise sur chaque commande Hevini dès ${min}, tant qu'ils sont membres`,
    upsell: (perk) => `Les membres Pro et Club ont ${perk}. `,
    seePro: "Découvrir Pro",
    remindMember: (code, off, min) => `Votre code membre ${code} vous fait économiser ${off} sur chaque commande dès ${min} sur `,
    remindWelcome: (code, off, min) => `Vous avez toujours votre code Hevini ? ${code} vous fait économiser ${off} sur une première commande dès ${min} sur `,
    preMember: (base, off, min) => `${base}, et votre code membre Hevini : ${off} de remise sur chaque commande dès ${min}.`,
    preCode: (base, off) => `${base}, et ${off} de remise sur votre première commande hevini.com avec votre propre code.`,
    weeklyMember: (code, off, min) => `Votre tarif membre chez Hevini : ${code} vous fait économiser ${off} sur chaque commande dès ${min}. `,
    weeklyShop: "Aller sur hevini.com",
    weeklyUpsell: (perk) => `Les membres Pro ont ${perk}.`,
  },
  welcome: {
    reason: (joined) => `Vous recevez cet e-mail parce que vous avez rejoint 10IS le ${joined} et demandé des conseils. C'est l'un des quatre courts e-mails de bienvenue.`,
    tag: "Bienvenue",
    tagOf: (n) => `Bienvenue · ${n} sur 4`,
    done: "C'est la fin de la bienvenue. À bientôt sur le court,",
    doneStringer: "C'est la fin de la bienvenue. À une file d'attente bien remplie,",
    fullQueue: "À une file d'attente bien remplie,",
  },
  playerWelcome: {
    eyebrow: "Bienvenue sur 10IS",
    headline: "Un cordage frais à chaque fois que vous jouez.",
    thanks: (hi) => `${hi} merci de nous avoir rejoints.`,
    intro:
      "10IS garde une trace de ce qu'il y a dans votre raquette et vous prévient quand il est temps de la recorder : avant que la balle commence à sortir et que votre bras commence à se plaindre. Trois choses suffisent pour démarrer :",
    steps: [
      { title: "Ajoutez votre raquette", body: "Le modèle, et combien d'heures vous jouez par semaine. Environ une minute." },
      { title: "Notez votre dernier recordage", body: "Une date approximative et le cordage suffisent. Le compteur démarre." },
      { title: "Activez les rappels", body: "Un e-mail par cordage, quand il a fait son temps." },
    ],
    button: "Ajouter ma raquette",
    subject: (name) => (name ? `Bienvenue sur 10IS, ${name}` : "Bienvenue sur 10IS"),
    preBase: "Préparez votre sac en deux minutes",
    pre: "Préparez votre sac en deux minutes et nous vous dirons quand votre cordage est fini.",
  },
  playerAddRacket: {
    eyebrow: "Votre sac",
    headline: "Avec quelle raquette jouez-vous ?",
    lead: (hi) => `${hi} 10IS devient utile dès qu'il connaît votre raquette.`,
    body: "Ajoutez-la avec votre rythme de jeu, et nous calculerons combien de temps votre cordage devrait tenir. Deux raquettes dans le sac ? Ajoutez les deux : l'offre gratuite en accepte trois.",
    note: "Le polyester est mort après environ 20 heures de jeu, même s'il ne casse jamais. Le multifilament et le boyau tiennent à peu près deux fois plus. C'est pour ça que vos heures de jeu comptent plus que la date.",
    noteLabel: "La règle du cordeur :",
    button: "Ajouter ma raquette",
    subject: "Avec quelle raquette jouez-vous ?",
    pre: "Ajoutez-la à 10IS en une minute et nous surveillons le cordage.",
  },
  playerReminders: {
    eyebrow: "Rappels de recordage",
    headline: "À quand remonte votre dernier recordage ?",
    lead: (hi) => `${hi} c'est ce qui rend 10IS utile. Dès que nous savons quand votre raquette a été cordée, nous pouvons vous dire quand le cordage est fini.`,
    steps: [
      { title: "Ajoutez votre raquette", body: "Pour connaître le modèle et votre rythme de jeu." },
      { title: "Notez votre dernier recordage", body: "Pas sûr de la date ? Une estimation vaut mieux que deviner sur le court." },
      { title: "Activez les e-mails de rappel", body: "Un e-mail par cordage, le jour où il faut recorder." },
    ],
    addRacket: "Ajouter ma raquette",
    turnOn: "Activer les rappels",
    logRestring: "Noter mon dernier recordage",
    calendar: "Vous préférez votre agenda ? Ouvrez une raquette et touchez « Ajouter au calendrier » pour un rappel le jour exact.",
    subject: "À quand remonte votre dernier recordage ?",
    pre: "Notez-le une fois et 10IS vous dit quand le cordage est fini.",
  },
  playerStringer: {
    eyebrow: "Votre cordeur",
    headline: "Votre cordeur, à deux touches.",
    lead: (hi) => `${hi} dernier conseil, promis.`,
    body: "Enregistrez votre cordeur dans 10IS. Quand un rappel arrive, vous le réservez depuis ce rappel, suivez le travail en direct (« sur la machine », « prête à récupérer »), et le nouveau cordage s'ajoute à l'historique de votre raquette.",
    invite: "Votre cordeur n'est pas encore sur 10IS ? Invitez-le depuis l'appli. C'est gratuit pour les boutiques.",
    book: "Réserver un recordage",
    find: "Trouver mon cordeur",
    subjectBook: "Réservez votre prochain recordage en deux touches",
    subjectFind: "Votre cordeur, à deux touches",
    pre: "Enregistrez votre cordeur une fois et réserver le prochain recordage prend quelques secondes.",
  },
  stringerWelcome: {
    eyebrow: "Bienvenue sur 10IS pour les cordeurs",
    headline: "Votre atelier de cordage, en ligne.",
    thanks: (hi) => `${hi} merci d'avoir amené votre boutique sur 10IS.`,
    intro:
      "Les joueurs vous réservent dans l'app et suivent l'état en direct, donc ils n'ont pas besoin de vous écrire pour savoir si c'est prêt. Chaque travail s'ajoute à l'historique de leur raquette, et quand le cordage arrive à échéance, leur rappel les renvoie directement chez vous.",
    steps: [
      { title: "Créez la page de votre boutique", body: "Tarifs, délai et horaires. Cinq minutes." },
      { title: "Partagez votre lien de réservation", body: "Sur Instagram, sur Google et sur l'affiche du comptoir." },
      { title: "Enregistrez vos clients au comptoir", body: "Ils reçoivent un lien pour ajouter leur raquette à 10IS, puis reviennent chez vous au bon moment." },
    ],
    open: "Ouvrir ma boutique",
    setUp: "Créer ma boutique",
    subject: (name) => (name ? `Bienvenue sur 10IS, ${name}. Remplissons votre file d'attente` : "Bienvenue sur 10IS. Remplissons votre file d'attente"),
    preBase: "Votre page boutique, votre lien de réservation et vos clients au comptoir",
    pre: "Votre page boutique, votre lien de réservation et vos clients au comptoir, en trois étapes.",
  },
  stringerShareLink: {
    noShopEyebrow: "Votre page boutique",
    noShopHeadline: "Votre page boutique prend cinq minutes.",
    noShopLead: (hi) => `${hi} les joueurs ne peuvent pas vous réserver tant que votre page boutique n'est pas en ligne.`,
    noShopBody: "Indiquez votre tarif de pose, le supplément express, le délai et les horaires. C'est tout. Vous pouvez prendre des réservations tout de suite, et les clients au comptoir sont toujours illimités et gratuits.",
    setUp: "Créer ma boutique",
    noShopSubject: "Votre page boutique prend cinq minutes",
    noShopPre: "Tarifs, délai, horaires. Ensuite, les joueurs peuvent vous réserver.",
    eyebrow: "Votre lien de réservation",
    headline: "Mettez votre lien de réservation là où les joueurs regardent.",
    lead: (hi, shop) => `${hi} ${shop} est en ligne sur 10IS. Faites-le savoir à vos joueurs.`,
    linkLabel: "Votre lien de réservation : ",
    steps: [
      { title: "Bio et stories Instagram", body: "Les joueurs touchent le lien et choisissent un cordage et une heure de dépôt." },
      { title: "Fiche Google Business", body: "Ajoutez-le comme lien de réservation pour que la recherche vous envoie des clients directement." },
      { title: "Une carte sur le comptoir", body: "« Réservez votre prochain recordage sur… » avec votre lien en dessous." },
    ],
    button: "Voir ma page boutique",
    subject: "Mettez votre lien de réservation là où les joueurs regardent",
    pre: (shop) => `${shop} est en ligne. Voici où le partager.`,
  },
  stringerWalkIns: {
    eyebrow: "Clients au comptoir",
    headline: "Transformez les clients de passage en habitués.",
    lead: (hi) => `${hi} l'essentiel de votre travail passe encore la porte. 10IS peut aussi faire revenir ces joueurs.`,
    steps: [
      { title: "Enregistrez le client", body: "Depuis votre file de travaux : nom, raquette, cordage et tension. Ajoutez son e-mail." },
      { title: "Il reçoit un e-mail « prête »", body: "Avec un lien privé pour ajouter la raquette à son propre sac 10IS." },
      { title: "Son rappel le ramène chez vous", body: "Quand le cordage est fini, il vous réserve à nouveau en une touche." },
    ],
    note: "Les clients au comptoir sont illimités dans toutes les offres, et ne comptent jamais dans votre quota de réservations.",
    log: "Enregistrer un client",
    setUp: "Créer ma boutique",
    subject: "Transformez les clients de passage en habitués",
    pre: "Enregistrez un client avec son e-mail et son prochain rappel le ramène chez vous.",
  },
  stringerOwnBag: {
    eyebrow: "Encore une chose",
    headline: "Vous cordez celles des autres. Qui corde la vôtre ?",
    lead: (hi) => `${hi} les cordonniers sont les plus mal chaussés, et la raquette du cordeur a encore le polyester du printemps dernier.`,
    body: "Ajoutez vos propres raquettes à votre sac 10IS et activez les rappels. Le même compteur que vos clients, pour savoir exactement ce qu'ils voient.",
    steps: [
      { title: "Ajoutez votre raquette", body: "Le modèle et vos heures par semaine." },
      { title: "Notez votre dernier recordage", body: "Soyez honnête." },
      { title: "Activez les e-mails de rappel", body: "Un par cordage." },
    ],
    button: "Ouvrir mon sac",
    subject: "Vous cordez celles des autres. Qui corde la vôtre ?",
    pre: "Mettez vos propres raquettes sur le même compteur de rappels que vos clients.",
  },
  weekly: {
    reason: (day) =>
      `Vous recevez cet e-mail parce que vous avez demandé les conseils 10IS et le point hebdo sur vos cordages. Il arrive le ${weekdayName(day, "fr")}, et seulement quand il y a quelque chose à dire.`,
    tag: (date) => `Hebdo · ${date}`,
    tipLabel: "Le conseil de la semaine :",
    tips: [
      "Un cordage perd de la tension dès qu'il est posé, qu'on joue ou non. Une raquette restée un mois dans le sac n'est pas fraîche.",
      "Vous cassez en moins de dix heures ? Essayez une jauge plus épaisse (1,30 au lieu de 1,25 mm) avant de changer de cordage.",
      "La chaleur tue la tension. Ne laissez pas votre sac dans la voiture par une journée chaude.",
      "Mal au bras ? Baissez de 1 à 2 kg, ou essayez un multifilament en travers. Un polyester rigide à forte tension est le suspect habituel.",
      "La vieille règle du cordeur : recorder autant de fois par an que vous jouez par semaine. Trois fois par semaine, c'est trois recordages par an, au minimum.",
      "Quand vos montants ne se remettent plus en place après une frappe, le polyester est mort. Il est temps de recorder.",
      "Cordage hybride : polyester en montants pour l'effet et le contrôle, multifilament souple ou boyau en travers pour le confort.",
      "Un cordage neuf paraît dur la première heure. Jugez un nouveau cordage après une séance complète, pas au bout de dix minutes.",
    ],
  },
  playerWeekly: {
    eyebrow: "Votre semaine cordage",
    headlineOverdue: "Il est temps de recorder.",
    headlineSoon: "Un recordage approche.",
    status: (hi, due, anyOverdue) =>
      `${hi} ${
        due.length === 1
          ? `${due[0].name} ${due[0].status === "overdue" ? "a fait son temps" : "est presque à recorder"}.`
          : `${due.length} de vos raquettes ${anyOverdue ? "doivent être recordées" : "sont presque à recorder"}.`
      } Réservez maintenant et vous ${due.length === 1 ? "l'aurez" : "les aurez"} pour votre prochain match.`,
    bookShop: (name) => `Réserver chez ${name}`,
    book: "Réserver un recordage",
    strungBefore: "Déjà recordée ? ",
    strungLink: "Notez-le dans 10IS",
    strungAfter: " et le compteur repart.",
    subject: (due) => {
      const overdue = due.filter((r) => r.status === "overdue");
      if (due.length > 1) return overdue.length ? `${due.length} raquettes doivent être recordées` : `${due.length} raquettes seront bientôt à recorder`;
      const r = due[0];
      const d = r.daysLeft ?? 0;
      if (r.status === "overdue") return `${r.name} : recordage en retard de ${Math.abs(d)} ${Math.abs(d) === 1 ? "jour" : "jours"}`;
      if (d === 0) return `${r.name} est à recorder aujourd'hui`;
      return `${r.name} est à recorder ${d === 1 ? "demain" : `dans ${d} jours`}`;
    },
  },
  stringerWeekly: {
    eyebrow: "Votre boutique cette semaine",
    headline: (shop) => `Votre semaine chez ${shop}.`,
    waiting: (n) => (n === 1 ? "1 demande de réservation attend votre accord." : `${n} demandes de réservation attendent votre accord.`),
    finished: (n) => `${n} ${n === 1 ? "raquette est sortie" : "raquettes sont sorties"} de la machine ces sept derniers jours.`,
    stands: "Voici où en est la boutique.",
    statNew: "nouvelles réservations",
    statFinished: "travaux terminés",
    statRevenue: "des travaux terminés",
    statQueue: "en file maintenant",
    customersDue: (n) =>
      `${n === 1 ? "1 de vos clients doit" : `${n} de vos clients doivent`} recorder dans les deux prochaines semaines. Leur rappel leur propose « réserver à nouveau » chez vous en une touche.`,
    customersDueLabel: "Ils reviennent chez vous :",
    review: "Voir les demandes",
    openQueue: "Ouvrir ma file",
    ownRackets: "Vos propres raquettes",
    walkInTip: "Conseil : enregistrez les clients au comptoir avec leur e-mail. Quand le travail est prêt, ils reçoivent un lien pour ajouter la raquette à 10IS, et leur rappel les ramène chez vous.",
    subjectWaiting: (n, shop) => `${n} ${n === 1 ? "demande" : "demandes"} de réservation en attente · ${shop}`,
    subjectFinished: (n, shop) => `${shop} : ${n} ${n === 1 ? "travail terminé" : "travaux terminés"} cette semaine`,
    subjectDue: (n) => (n === 1 ? "1 client bientôt à recorder" : `${n} clients bientôt à recorder`),
    subjectWeek: (shop) => `Votre semaine chez ${shop}`,
    pre: (b, f, rev, q) => `${b} nouvelles réservations · ${f} terminés · ${rev} · ${q} en file`,
  },
  reminder: {
    subjectOne: (name) => `Il est temps de recorder ${name}`,
    subjectMany: (n) => `${n} raquettes sont à recorder`,
    eyebrow: "Rappel de recordage",
    headlineOne: (name) => `${name} a besoin d'un cordage frais.`,
    headlineMany: "Vos cordages sont à refaire.",
    lead: (hi) => `${hi} voici où en sont vos cordages :`,
    body: "Un cordage frais garde les mêmes sensations et protège votre bras. Une fois recordée, notez-le dans 10IS et le compteur repart.",
    button: "Ouvrir mon sac",
    reason: "Vous recevez cet e-mail parce que les rappels de recordage sont activés. Un e-mail par cordage.",
    unsub: "Désactiver les e-mails de rappel",
  },
  remindersOn: {
    eyebrow: "Rappels de recordage",
    subject: (racket) => `Quand avez-vous recordé ${racket} pour la dernière fois ?`,
    pre: "Choisissez la réponse la plus proche et nous vous écrirons le moment venu.",
    lead: (hi, racket) => `${hi} vous avez enregistré ${racket} dans 10IS, mais vos e-mails de rappel sont toujours désactivés. C'est notre erreur : nous ne vous avons jamais demandé cette date à l'enregistrement.`,
    body: "Ouvrez votre sac, choisissez la réponse la plus proche (une estimation suffit) et touchez « M'écrire le moment venu ». Nous calculerons le jour selon votre temps de jeu et vous enverrons un e-mail par cordage.",
    reason: "Vous recevez cet e-mail parce que vous avez rejoint 10IS et accepté d'avoir de nos nouvelles.",
  },
  booking: {
    reason: "Vous recevez cet e-mail suite à un recordage réservé via 10IS.",
    status: {
      requested: "Demandé",
      accepted: "Confirmé",
      in_progress: "Sur la machine",
      ready: "Prête à récupérer",
      collected: "Récupérée",
      cancelled: "Annulé",
      declined: "Refusé",
    },
    eyebrowReady: "Prête à récupérer",
    eyebrowAccepted: "Réservation confirmée",
    eyebrowUpdate: "Votre réservation",
    lineReady: (racket, shop) => `${racket} est cordée et prête à récupérer chez ${shop}.`,
    lineQueued: (racket, shop) => `${shop} a votre ${racket} dans sa file d'attente.`,
    lineAccepted: (racket, shop) => `${shop} a confirmé votre recordage pour ${racket}.`,
    lineDeclined: (shop) => `${shop} ne peut pas prendre ce recordage. Réservez un autre cordeur dans 10IS.`,
    headlineReady: "Votre raquette est prête.",
    headlineQueued: "Votre raquette est dans la file d'attente.",
    headlineAccepted: "C'est réservé.",
    headlineDeclined: "Cette fois, ça n'a pas pu se faire.",
    walkInLine: (shop) => `Ajoutez-la à 10IS (gratuit) et vous recevrez un rappel quand ce cordage aura fait son temps, avec une touche pour réserver à nouveau chez ${shop}.`,
    addRacket: "Ajouter ma raquette à 10IS",
    findAnother: "Trouver un autre cordeur",
    track: "Suivre dans 10IS",
  },
  pickup: {
    subject: (racket, shop) => `Votre ${racket} vous attend chez ${shop}`,
    eyebrow: "Prête à récupérer",
    headline: "Votre raquette vous attend toujours.",
    line: (shop, racket, days, where) => `${shop} a terminé votre ${racket} il y a ${days} jours et elle est prête à récupérer${where ? ` au ${where}` : ""}.`,
    hours: (h) => `Horaires : ${h}.`,
    call: (phone) => `Vous ne pouvez pas passer ? Appelez-les au ${phone}.`,
    button: "Voir ma réservation",
  },
  stringerJoined: {
    eyebrow: "Votre invitation a marché",
    headline: (shop) => `${shop} est sur 10IS.`,
    body: (city) =>
      `Vous les avez invités, et ils ont ouvert leur boutique${city ? ` à ${city}` : ""}. Ils sont maintenant dans vos cordeurs : choisissez un jour, déposez la raquette et suivez-la de la file d'attente jusqu'à « prête ».`,
    book: (shop) => `Réserver chez ${shop}`,
    thanks: "Merci de les avoir fait venir.",
    subject: (shop) => `${shop} a rejoint 10IS. Vous pouvez les réserver`,
    pre: (shop) => `Vous avez invité ${shop}. Votre prochain recordage, c'est deux touches.`,
    reason: "Vous recevez cet e-mail parce que vous avez invité ce cordeur sur 10IS.",
  },
  password: {
    subjectReset: "Réinitialisez votre mot de passe 10IS",
    subjectSet: "Créez votre mot de passe 10IS",
    actionReset: "réinitialiser votre mot de passe 10IS",
    actionSet: "créer un mot de passe pour votre compte 10IS",
    textLine: (action) => `Utilisez ce lien pour ${action}. Il fonctionne une fois, pendant 1 heure :`,
    htmlLine: (action) => `Utilisez le bouton ci-dessous pour ${action}. Il fonctionne une fois, pendant 1 heure.`,
    button: "Choisir un nouveau mot de passe",
    ignore: "Si vous n'avez rien demandé, ignorez cet e-mail ; votre mot de passe ne changera pas.",
  },
};

// ─── Deutsch (du) ───────────────────────────────────────────────────────────

const de: EmailStrings = {
  lang: "de",
  hi: (name) => (name ? `Hallo ${name},` : "Hallo,"),
  layout: { emailSettings: "E-Mail-Einstellungen", madeBy: "10IS ist von Hevini Sporting" },
  signoff: { default: "Wir sehen uns auf dem Platz,", team: "Dein 10IS-Team", reply: "antworte einfach, die Mail landet direkt bei uns" },
  unsubscribe: "Abmelden",
  discount: { button: "Mit meinem Code einkaufen", yourCode: "Dein Code", shopWithIt: "Mit Code einkaufen" },
  racket: {
    none: "Noch keine Bespannung eingetragen",
    left: (pct) => `${pct} % übrig`,
    days: (d) => (d < -1 ? `Seit ${Math.abs(d)} Tagen überfällig` : d === -1 ? "Seit 1 Tag überfällig" : d === 0 ? "Heute fällig" : d === 1 ? "Morgen fällig" : `Fällig in ${d} Tagen`),
  },
  hevini: {
    usPlayer: "Wir sind Hevini, das Team hinter 10IS. Wir machen auch Tenniskleidung und verkaufen Schläger auf hevini.com.",
    usStringer: "Wir sind Hevini, das Team hinter 10IS. Schläger und Tenniskleidung auf hevini.com.",
    memberLead: (us) => `${us} Deine Mitgliedschaft bringt dir dort Mitgliederpreise. Hier ist dein Code:`,
    memberEyebrow: "hevini.com · Mitgliederpreis",
    memberTitle: (off, min) => `${off} Rabatt auf jede Bestellung ab ${min}`,
    memberFine: (min) => `Auf jede Bestellung ab ${min}, solange du Mitglied bist. Er gehört nur dir: ein Code pro Mitglied, und er funktioniert nicht mehr, wenn dein Abo endet.`,
    welcomeEyebrow: "hevini.com · nur für dich",
    welcomeTitle: (off) => `${off} Rabatt auf deine erste Bestellung`,
    welcomeLead: (us) => `${us} Hier ist ein Code, der nur dir gehört:`,
    welcomeFine: (min) => `Einmal einlösbar, bei einer Bestellung ab ${min}. Der Button löst ihn für dich ein.`,
    codeComing: (us, off, min) => `${us} Der Shop öffnet bald, und du bekommst ${off} Rabatt auf deine erste Bestellung ab ${min}. Deinen Code schicken wir dir am Eröffnungstag per E-Mail.`,
    codeComingLabel: "hevini.com:",
    perkLine: (off, min) => `${off} Rabatt auf jede Hevini-Bestellung ab ${min}, solange sie Mitglied sind`,
    upsell: (perk) => `Pro- und Club-Mitglieder bekommen ${perk}. `,
    seePro: "Pro ansehen",
    remindMember: (code, off, min) => `Dein Mitgliedercode ${code} spart dir ${off} bei jeder Bestellung ab ${min} auf `,
    remindWelcome: (code, off, min) => `Hast du deinen Hevini-Code noch? ${code} spart dir ${off} bei einer ersten Bestellung ab ${min} auf `,
    preMember: (base, off, min) => `${base}, plus dein Hevini-Mitgliedercode: ${off} Rabatt auf jede Bestellung ab ${min}.`,
    preCode: (base, off) => `${base}, plus ${off} Rabatt auf deine erste hevini.com-Bestellung mit deinem eigenen Code.`,
    weeklyMember: (code, off, min) => `Dein Mitgliederpreis bei Hevini: ${code} spart dir ${off} bei jeder Bestellung ab ${min}. `,
    weeklyShop: "Zu hevini.com",
    weeklyUpsell: (perk) => `Pro-Mitglieder bekommen ${perk}.`,
  },
  welcome: {
    reason: (joined) => `Du bekommst diese E-Mail, weil du dich am ${joined} bei 10IS angemeldet und Tipps bestellt hast. Sie ist eine von vier kurzen Willkommensmails.`,
    tag: "Willkommen",
    tagOf: (n) => `Willkommen · ${n} von 4`,
    done: "Das war's mit der Begrüßung. Wir sehen uns auf dem Platz,",
    doneStringer: "Das war's mit der Begrüßung. Auf eine volle Warteschlange,",
    fullQueue: "Auf eine volle Warteschlange,",
  },
  playerWelcome: {
    eyebrow: "Willkommen bei 10IS",
    headline: "Frische Saiten, jedes Mal wenn du spielst.",
    thanks: (hi) => `${hi} schön, dass du dabei bist.`,
    intro:
      "10IS merkt sich, was in deinem Schläger steckt, und sagt dir, wann eine neue Bespannung fällig ist: bevor die Bälle lang werden und dein Arm sich beschwert. Drei Dinge, und du bist startklar:",
    steps: [
      { title: "Füge deinen Schläger hinzu", body: "Modell und wie viele Stunden pro Woche du spielst. Etwa eine Minute." },
      { title: "Trag deine letzte Bespannung ein", body: "Ein ungefähres Datum und die Saite reichen. Dann läuft die Uhr." },
      { title: "Schalte Erinnerungen ein", body: "Eine E-Mail pro Bespannung, wenn sie ihre beste Zeit hinter sich hat." },
    ],
    button: "Schläger hinzufügen",
    subject: (name) => (name ? `Willkommen bei 10IS, ${name}` : "Willkommen bei 10IS"),
    preBase: "Richte deine Tasche in zwei Minuten ein",
    pre: "Richte deine Tasche in zwei Minuten ein, und wir sagen dir, wann deine Saiten durch sind.",
  },
  playerAddRacket: {
    eyebrow: "Deine Tasche",
    headline: "Mit welchem Schläger spielst du?",
    lead: (hi) => `${hi} nützlich wird 10IS, sobald es deinen Schläger kennt.`,
    body: "Füge ihn hinzu und sag uns, wie oft du spielst, dann rechnen wir aus, wie lange deine Saiten halten sollten. Zwei Schläger in der Tasche? Füge beide hinzu: Im kostenlosen Plan haben drei Platz.",
    note: "Polyester ist nach etwa 20 Spielstunden tot, auch wenn die Saite nie reißt. Multifilament und Darm halten ungefähr doppelt so lange. Deshalb zählen deine Spielstunden mehr als das Datum.",
    noteLabel: "Faustregel vom Bespanner:",
    button: "Schläger hinzufügen",
    subject: "Mit welchem Schläger spielst du?",
    pre: "Füge ihn in einer Minute zu 10IS hinzu, und wir behalten die Saiten im Blick.",
  },
  playerReminders: {
    eyebrow: "Bespannungs-Erinnerungen",
    headline: "Wann hast du zuletzt neu bespannen lassen?",
    lead: (hi) => `${hi} das ist der Teil, der 10IS nützlich macht. Sobald wir wissen, wann dein Schläger zuletzt bespannt wurde, sagen wir dir, wann die Saiten durch sind.`,
    steps: [
      { title: "Füge deinen Schläger hinzu", body: "Damit wir Modell und Spielzeit kennen." },
      { title: "Trag deine letzte Bespannung ein", body: "Datum nicht sicher? Eine Schätzung ist besser als Raten auf dem Platz." },
      { title: "Schalte Erinnerungsmails ein", body: "Eine E-Mail pro Bespannung, am Tag, an dem sie fällig ist." },
    ],
    addRacket: "Schläger hinzufügen",
    turnOn: "Erinnerungen einschalten",
    logRestring: "Letzte Bespannung eintragen",
    calendar: "Lieber im Kalender? Öffne einen Schläger und tippe auf „Zum Kalender hinzufügen“ für eine Erinnerung am genauen Tag.",
    subject: "Wann hast du zuletzt neu bespannen lassen?",
    pre: "Einmal eintragen, und 10IS sagt dir, wann die Saiten durch sind.",
  },
  playerStringer: {
    eyebrow: "Dein Bespanner",
    headline: "Dein Bespanner, zwei Klicks entfernt.",
    lead: (hi) => `${hi} letzter Tipp von uns, versprochen.`,
    body: "Speichere deinen Bespanner in 10IS. Wenn eine Erinnerung kommt, buchst du ihn direkt daraus, verfolgst den Auftrag live („auf der Maschine“, „abholbereit“), und die neue Bespannung landet direkt in der Historie deines Schlägers.",
    invite: "Dein Bespanner ist noch nicht bei 10IS? Lade ihn aus der App ein. Für Shops ist es kostenlos.",
    book: "Bespannung buchen",
    find: "Meinen Bespanner finden",
    subjectBook: "Buch deine nächste Bespannung mit zwei Klicks",
    subjectFind: "Dein Bespanner, zwei Klicks entfernt",
    pre: "Speichere deinen Bespanner einmal, und die nächste Buchung dauert Sekunden.",
  },
  stringerWelcome: {
    eyebrow: "Willkommen bei 10IS für Bespanner",
    headline: "Deine Bespannwerkstatt, online.",
    thanks: (hi) => `${hi} danke, dass du deinen Shop zu 10IS bringst.`,
    intro:
      "Spieler buchen dich in der App und sehen den Status live, also müssen sie dir nicht schreiben, um zu fragen, ob er fertig ist. Jeder Auftrag landet in der Historie ihres Schlägers, und wenn die Saiten fällig sind, schickt ihre Erinnerung sie direkt zu dir zurück.",
    steps: [
      { title: "Richte deine Shopseite ein", body: "Preise, Bearbeitungszeit und Öffnungszeiten. Fünf Minuten." },
      { title: "Teile deinen Buchungslink", body: "Auf Instagram, bei Google und auf dem Schild an deiner Theke." },
      { title: "Trag deine Laufkundschaft ein", body: "Kunden bekommen einen Link, um ihren Schläger zu 10IS hinzuzufügen, und kommen wieder zu dir, wenn es so weit ist." },
    ],
    open: "Meinen Shop öffnen",
    setUp: "Meinen Shop einrichten",
    subject: (name) => (name ? `Willkommen bei 10IS, ${name}. Lass uns deine Warteschlange füllen` : "Willkommen bei 10IS. Lass uns deine Warteschlange füllen"),
    preBase: "Deine Shopseite, dein Buchungslink und deine Laufkundschaft",
    pre: "Deine Shopseite, dein Buchungslink und deine Laufkundschaft, in drei Schritten.",
  },
  stringerShareLink: {
    noShopEyebrow: "Deine Shopseite",
    noShopHeadline: "Deine Shopseite dauert fünf Minuten.",
    noShopLead: (hi) => `${hi} Spieler können dich erst buchen, wenn deine Shopseite online ist.`,
    noShopBody: "Trag deinen Arbeitspreis, den Express-Aufschlag, die Bearbeitungszeit und deine Öffnungszeiten ein. Das war's. Du kannst sofort Buchungen annehmen, und Laufkundschaft ist immer unbegrenzt und kostenlos.",
    setUp: "Meinen Shop einrichten",
    noShopSubject: "Deine Shopseite dauert fünf Minuten",
    noShopPre: "Preise, Bearbeitungszeit, Öffnungszeiten. Dann können Spieler dich buchen.",
    eyebrow: "Dein Buchungslink",
    headline: "Setz deinen Buchungslink dahin, wo Spieler hinschauen.",
    lead: (hi, shop) => `${hi} ${shop} ist jetzt auf 10IS. Sag es deinen Spielern.`,
    linkLabel: "Dein Buchungslink: ",
    steps: [
      { title: "Instagram-Bio und Storys", body: "Spieler tippen drauf und wählen eine Saite und eine Abgabezeit." },
      { title: "Google-Unternehmensprofil", body: "Trag ihn als Buchungslink ein, dann schickt die Suche dir Leute direkt zu." },
      { title: "Eine Karte auf der Theke", body: "„Buch deine nächste Bespannung unter…“ mit deinem Link darunter." },
    ],
    button: "Meine Shopseite ansehen",
    subject: "Setz deinen Buchungslink dahin, wo Spieler hinschauen",
    pre: (shop) => `${shop} ist online. Hier kannst du ihn teilen.`,
  },
  stringerWalkIns: {
    eyebrow: "Laufkundschaft",
    headline: "Mach aus Laufkundschaft Stammkunden.",
    lead: (hi) => `${hi} der Großteil deiner Arbeit kommt immer noch zur Tür herein. 10IS kann auch diese Spieler zurückbringen.`,
    steps: [
      { title: "Trag den Auftrag ein", body: "Aus deiner Auftragsliste: Name, Schläger, Saite und Spannung. Füge die E-Mail hinzu." },
      { title: "Sie bekommen eine „Fertig“-Mail", body: "Mit einem privaten Link, um den Schläger in ihre eigene 10IS-Tasche zu legen." },
      { title: "Ihre Erinnerung bringt sie zurück", body: "Wenn die Saiten fällig sind, buchen sie dich mit einem Fingertipp wieder." },
    ],
    note: "Laufkundschaft ist in jedem Plan unbegrenzt und zählt nie zu deinem Buchungskontingent.",
    log: "Laufkunden eintragen",
    setUp: "Meinen Shop einrichten",
    subject: "Mach aus Laufkundschaft Stammkunden",
    pre: "Trag Laufkunden mit ihrer E-Mail ein, und ihre nächste Erinnerung bringt sie zu dir zurück.",
  },
  stringerOwnBag: {
    eyebrow: "Noch eine Sache",
    headline: "Du bespannst die Schläger aller anderen. Wer bespannt deinen?",
    lead: (hi) => `${hi} der Schuster hat die schlechtesten Schuhe, und im Schläger des Bespanners steckt noch das Poly vom letzten Frühjahr.`,
    body: "Füge deine eigenen Schläger zu deiner 10IS-Tasche hinzu und schalte Erinnerungen ein. Dieselbe Uhr wie bei deinen Kunden, so weißt du genau, was sie sehen.",
    steps: [
      { title: "Füge deinen Schläger hinzu", body: "Modell und Stunden pro Woche." },
      { title: "Trag deine letzte Bespannung ein", body: "Sei ehrlich." },
      { title: "Schalte Erinnerungsmails ein", body: "Eine pro Bespannung." },
    ],
    button: "Meine Tasche öffnen",
    subject: "Du bespannst die Schläger aller anderen. Wer bespannt deinen?",
    pre: "Stell deine eigenen Schläger auf dieselbe Erinnerungsuhr wie die deiner Kunden.",
  },
  weekly: {
    reason: (day) =>
      `Du bekommst diese E-Mail, weil du 10IS-Tipps und den wöchentlichen Saiten-Check bestellt hast. Sie kommt immer am ${weekdayName(day, "de")}, und nur, wenn es etwas zu sagen gibt.`,
    tag: (date) => `Wochenmail · ${date}`,
    tipLabel: "Tipp der Woche:",
    tips: [
      "Saiten verlieren Spannung, sobald sie aufgezogen sind, ob du spielst oder nicht. Ein Schläger, der einen Monat in der Tasche lag, ist nicht frisch.",
      "Reißen deine Saiten in unter zehn Stunden? Probier eine dickere Stärke (1,30 statt 1,25 mm), bevor du die Saite wechselst.",
      "Hitze killt die Spannung. Lass deine Tasche an heißen Tagen nicht im Auto.",
      "Arm tut weh? Geh 1 bis 2 kg runter, oder probier eine Multifilament-Quersaite. Steifes Poly mit hoher Spannung ist der übliche Verdächtige.",
      "Die alte Bespanner-Regel: so oft im Jahr neu bespannen, wie du pro Woche spielst. Dreimal pro Woche heißt mindestens drei Bespannungen im Jahr.",
      "Wenn deine Längssaiten nach einem Schlag nicht mehr zurückschnappen, ist das Poly tot. Zeit für eine neue Bespannung.",
      "Hybridbespannung: Poly längs für Spin und Kontrolle, eine weiche Multi- oder Darmsaite quer für Komfort.",
      "Neue Saiten fühlen sich in der ersten Stunde hart an. Beurteile eine neue Bespannung nach einer ganzen Einheit, nicht nach zehn Minuten.",
    ],
  },
  playerWeekly: {
    eyebrow: "Deine Saiten-Woche",
    headlineOverdue: "Zeit für frische Saiten.",
    headlineSoon: "Bald ist eine Bespannung fällig.",
    status: (hi, due, anyOverdue) =>
      `${hi} ${
        due.length === 1
          ? `${due[0].name} ${due[0].status === "overdue" ? "hat seine beste Zeit hinter sich" : "ist bald fällig"}.`
          : `${due.length} deiner Schläger ${anyOverdue ? "brauchen" : "brauchen bald"} eine neue Bespannung.`
      } Buch jetzt, dann hast du ${due.length === 1 ? "ihn" : "sie"} zum nächsten Match zurück.`,
    bookShop: (name) => `${name} buchen`,
    book: "Bespannung buchen",
    strungBefore: "Schon neu bespannt? ",
    strungLink: "Trag es in 10IS ein",
    strungAfter: ", und die Uhr läuft von vorn.",
    subject: (due) => {
      const overdue = due.filter((r) => r.status === "overdue");
      if (due.length > 1) return overdue.length ? `${due.length} Schläger brauchen frische Saiten` : `${due.length} Schläger brauchen bald eine neue Bespannung`;
      const r = due[0];
      const d = r.daysLeft ?? 0;
      if (r.status === "overdue") return `${r.name}: Bespannung seit ${Math.abs(d)} ${Math.abs(d) === 1 ? "Tag" : "Tagen"} überfällig`;
      if (d === 0) return `${r.name} braucht heute eine neue Bespannung`;
      return `${r.name} braucht ${d === 1 ? "morgen" : `in ${d} Tagen`} eine neue Bespannung`;
    },
  },
  stringerWeekly: {
    eyebrow: "Dein Shop diese Woche",
    headline: (shop) => `Deine Woche bei ${shop}.`,
    waiting: (n) => (n === 1 ? "1 Buchungsanfrage wartet darauf, dass du sie annimmst." : `${n} Buchungsanfragen warten darauf, dass du sie annimmst.`),
    finished: (n) => `${n} Schläger in den letzten sieben Tagen von der Maschine.`,
    stands: "So steht dein Shop da.",
    statNew: "neue Buchungen",
    statFinished: "fertige Aufträge",
    statRevenue: "aus fertigen Aufträgen",
    statQueue: "gerade in der Warteschlange",
    customersDue: (n) =>
      `${n === 1 ? "1 deiner Kunden braucht" : `${n} deiner Kunden brauchen`} in den nächsten zwei Wochen eine neue Bespannung. Ihre Erinnerung gibt ihnen ein „Wieder buchen“ bei dir mit einem Fingertipp.`,
    customersDueLabel: "Sie kommen zu dir zurück:",
    review: "Anfragen ansehen",
    openQueue: "Warteschlange öffnen",
    ownRackets: "Deine eigenen Schläger",
    walkInTip: "Tipp: Trag Laufkunden mit ihrer E-Mail ein. Wenn der Auftrag fertig ist, bekommen sie einen Link, um den Schläger zu 10IS hinzuzufügen, und ihre Erinnerung bringt sie zu dir zurück.",
    subjectWaiting: (n, shop) => `${n} ${n === 1 ? "Buchungsanfrage wartet" : "Buchungsanfragen warten"} · ${shop}`,
    subjectFinished: (n, shop) => `${shop}: ${n} ${n === 1 ? "Auftrag" : "Aufträge"} diese Woche fertig`,
    subjectDue: (n) => (n === 1 ? "1 Kunde braucht bald eine neue Bespannung" : `${n} Kunden brauchen bald eine neue Bespannung`),
    subjectWeek: (shop) => `Deine Woche bei ${shop}`,
    pre: (b, f, rev, q) => `${b} neue Buchungen · ${f} fertig · ${rev} · ${q} in der Warteschlange`,
  },
  reminder: {
    subjectOne: (name) => `Zeit für eine neue Bespannung: ${name}`,
    subjectMany: (n) => `${n} Schläger brauchen eine neue Bespannung`,
    eyebrow: "Bespannungs-Erinnerung",
    headlineOne: (name) => `${name} braucht frische Saiten.`,
    headlineMany: "Deine Saiten sind fällig.",
    lead: (hi) => `${hi} so steht es um deine Saiten:`,
    body: "Frische Saiten halten dein Gefühl für den Ball konstant und schonen deinen Arm. Wenn es erledigt ist, trag es in 10IS ein, und die Uhr läuft von vorn.",
    button: "Meine Tasche öffnen",
    reason: "Du bekommst diese E-Mail, weil deine Bespannungs-Erinnerungen eingeschaltet sind. Eine E-Mail pro Bespannung.",
    unsub: "Erinnerungsmails ausschalten",
  },
  remindersOn: {
    eyebrow: "Bespannungs-Erinnerungen",
    subject: (racket) => `Wann wurde ${racket} zuletzt bespannt?`,
    pre: "Wähle die Antwort, die am besten passt, und wir schreiben dir, wenn es wieder so weit ist.",
    lead: (hi, racket) => `${hi} du hast ${racket} in 10IS gespeichert, aber deine Erinnerungs-E-Mails sind noch aus. Das war unser Fehler: Wir haben dich beim Speichern nie nach diesem Datum gefragt.`,
    body: "Öffne deine Tasche, wähle die Antwort, die am besten passt (geschätzt reicht), und tippe auf „E-Mail schicken, wenn fällig“. Den Tag berechnen wir danach, wie viel du spielst. Du bekommst eine E-Mail pro Bespannung.",
    reason: "Du bekommst diese E-Mail, weil du bei 10IS bist und von uns hören wolltest.",
  },
  booking: {
    reason: "Du bekommst diese E-Mail wegen einer Bespannung, die über 10IS gebucht wurde.",
    status: {
      requested: "Angefragt",
      accepted: "Bestätigt",
      in_progress: "Auf der Maschine",
      ready: "Abholbereit",
      collected: "Abgeholt",
      cancelled: "Storniert",
      declined: "Abgelehnt",
    },
    eyebrowReady: "Abholbereit",
    eyebrowAccepted: "Buchung bestätigt",
    eyebrowUpdate: "Neues zu deiner Buchung",
    lineReady: (racket, shop) => `${racket} ist bespannt und bei ${shop} abholbereit.`,
    lineQueued: (racket, shop) => `${shop} hat deinen ${racket} in der Warteschlange.`,
    lineAccepted: (racket, shop) => `${shop} hat deine Bespannung für ${racket} bestätigt.`,
    lineDeclined: (shop) => `${shop} kann diese Bespannung nicht übernehmen. Buch einen anderen Bespanner in 10IS.`,
    headlineReady: "Dein Schläger ist fertig.",
    headlineQueued: "Dein Schläger ist in der Warteschlange.",
    headlineAccepted: "Du bist eingebucht.",
    headlineDeclined: "Das hat leider nicht geklappt.",
    walkInLine: (shop) => `Füge ihn zu 10IS hinzu (kostenlos), dann erinnern wir dich, wenn diese Saiten ihre beste Zeit hinter sich haben, und du buchst ${shop} mit einem Fingertipp wieder.`,
    addRacket: "Schläger zu 10IS hinzufügen",
    findAnother: "Anderen Bespanner finden",
    track: "In 10IS verfolgen",
  },
  pickup: {
    subject: (racket, shop) => `Dein ${racket} wartet bei ${shop}`,
    eyebrow: "Abholbereit",
    headline: "Dein Schläger wartet noch auf dich.",
    line: (shop, racket, days, where) => `${shop} hat deinen ${racket} vor ${days} Tagen fertig bespannt, und er ist abholbereit${where ? ` in ${where}` : ""}.`,
    hours: (h) => `Öffnungszeiten: ${h}.`,
    call: (phone) => `Du schaffst es nicht? Ruf sie an: ${phone}.`,
    button: "Meine Buchung ansehen",
  },
  stringerJoined: {
    eyebrow: "Deine Einladung hat geklappt",
    headline: (shop) => `${shop} ist auf 10IS.`,
    body: (city) =>
      `Du hast sie eingeladen, und sie haben ihren Shop eröffnet${city ? ` in ${city}` : ""}. Sie sind jetzt bei deinen Bespannern: Tag wählen, Schläger abgeben und zusehen, wie er von der Warteschlange zu „abholbereit“ wandert.`,
    book: (shop) => `${shop} buchen`,
    thanks: "Danke, dass du sie dazugeholt hast.",
    subject: (shop) => `${shop} ist jetzt bei 10IS. Du kannst sie buchen`,
    pre: (shop) => `Du hast ${shop} eingeladen. Deine nächste Bespannung ist zwei Klicks entfernt.`,
    reason: "Du bekommst diese E-Mail, weil du diesen Bespanner zu 10IS eingeladen hast.",
  },
  password: {
    subjectReset: "Setz dein 10IS-Passwort zurück",
    subjectSet: "Leg dein 10IS-Passwort fest",
    actionReset: "dein 10IS-Passwort zurückzusetzen",
    actionSet: "ein Passwort für dein 10IS-Konto festzulegen",
    textLine: (action) => `Nutze diesen Link, um ${action}. Er funktioniert einmal, für 1 Stunde:`,
    htmlLine: (action) => `Nutze den Button unten, um ${action}. Er funktioniert einmal, für 1 Stunde.`,
    button: "Neues Passwort wählen",
    ignore: "Wenn du das nicht angefordert hast, ignoriere diese E-Mail einfach; dein Passwort bleibt, wie es ist.",
  },
};

export const STRINGS: Record<Locale, EmailStrings> = { en, es, fr, de };

/** The words for one reader. Anything missing or unknown means English. */
export const tr = (locale: unknown): EmailStrings => STRINGS[emailLocale(locale)];
