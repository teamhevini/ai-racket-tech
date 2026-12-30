import { runEmailCheck } from "../ops/email-check";
import { track } from "../ops/pulse";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../db";
import { discountCodes, savedStringers, shops, users, type DiscountCode, type User } from "@shared/schema";
import { PLANS } from "@shared/tiers";
import { log } from "../log";
import { emailConfig, isDeliverable } from "./config";
import { people, playerFacts, racketHealth, shopWeek, type Audience, type Person, type RacketHealth } from "./context";
import { codeFor, shopLink, shopifyConfigured, syncCodes, type CodeStore } from "./discount";
import { syncMemberPerks } from "../perk";
import { getStripe } from "../routes/billing";

function stripeOrNull() {
  try {
    return getStripe();
  } catch {
    return null;
  }
}
import { ledgerFor, recentlyMailed, recordSkip, retryable, sendOnce } from "./ledger";
import { pause, type Sender } from "./send";
import { listUnsubscribeHeaders, mailer, recordEmailEvent, unsubscribeUrl } from "../email";
import * as T from "./templates";
import { emailLocale, formatDate, tr, type Locale } from "./strings";

/**
 * The 10IS email programme: a welcome series for new members and a weekly email.
 *
 * Runs every few minutes inside the server (and on POST /api/cron/emails). Each run
 * works out what is due *now* from the database, so it's safe to run as often as you
 * like, from as many places as you like: the ledger lets each email out exactly once.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;

export interface RunOpts {
  send?: Sender | null;
  now?: Date;
  /** Shopify, or a stand-in in tests. null = codes aren't synced to a store. */
  store?: CodeStore | null;
  /** Who can receive mail. Defaults to skipping example.com and other dead addresses. */
  deliverable?: (email: string) => boolean;
  /** Gap between sends, to stay under Resend's rate limit. */
  pauseMs?: number;
  /** Shopify adds codes in the background; how long to wait between checks. */
  codeWaitMs?: number;
  /** Send the weekly email now even if it isn't the weekly slot (admin test runs). */
  forceWeekly?: boolean;
}

function resolve(opts: RunOpts) {
  const send = opts.send === undefined ? mailer() : opts.send;
  return {
    send,
    now: opts.now ?? new Date(),
    store: opts.store,
    deliverable: opts.deliverable ?? isDeliverable,
    pauseMs: opts.pauseMs ?? (opts.send === undefined && send ? 600 : 0),
    codeWaitMs: opts.codeWaitMs,
  };
}

// ─── Dates in the programme's time zone ─────────────────────────────────────

function zoned(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: emailConfig.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), weekday };
}

const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: emailConfig.timeZone, ...o }).format(d);

/** Is it the weekly email's day and hour? The key names this week's send, e.g. "2026-12-03". */
export function weeklySlot(now: Date) {
  const z = zoned(now);
  return {
    due: z.weekday === emailConfig.weeklyDay && z.hour >= emailConfig.weeklyHour,
    key: z.date,
    tag: `Weekly · ${fmt(now, { weekday: "short", day: "numeric", month: "short" })}`,
  };
}

/** Checked again right before each send: someone may have unsubscribed while this run was going. */
async function stillOptedIn(userId: number) {
  const [u] = await db.select({ on: users.emailMarketing, off: users.unsubscribedAt }).from(users).where(eq(users.id, userId));
  return !!u && u.on && !u.off;
}

// ─── Welcome series ─────────────────────────────────────────────────────────

export interface WelcomeStep {
  id: string;
  /** Days after signing up. */
  day: number;
  /** How long after its day the step may still go out (e.g. the server was down). After that it's dropped. */
  graceDays: number;
}

export const WELCOME_STEPS: Record<Exclude<Audience, "none">, WelcomeStep[]> = {
  player: [
    { id: "player-welcome", day: 0, graceDays: 3 },
    { id: "player-add-racket", day: 2, graceDays: 2 },
    { id: "player-reminders", day: 5, graceDays: 2 },
    { id: "player-stringer", day: 11, graceDays: 3 },
  ],
  stringer: [
    { id: "stringer-welcome", day: 0, graceDays: 3 },
    { id: "stringer-share-link", day: 2, graceDays: 2 },
    { id: "stringer-walk-ins", day: 5, graceDays: 2 },
    { id: "stringer-own-bag", day: 11, graceDays: 3 },
  ],
};

/** If an existing customer reaches a step having already done what it asks, we don't send it. */
const SERIES_DAYS = 16;
/** A new stringer's code is usually live in seconds; if the store is slow, wait this long before sending without it. */
const CODE_WAIT = HOUR;
/** At most one marketing email per person per day. */
const SPACING = 20 * HOUR;

/** The step a person should get now, if any. Earlier steps that were missed are dropped, not bunched up. */
export function dueStep(
  audience: Exclude<Audience, "none">,
  joinedAt: Date,
  now: Date,
  handled: Set<string>,
): WelcomeStep | null {
  for (const step of WELCOME_STEPS[audience]) {
    const due = joinedAt.getTime() + step.day * DAY;
    if (now.getTime() < due) return null;
    if (now.getTime() >= due + step.graceDays * DAY) continue;
    if (!handled.has(step.id)) return step;
  }
  return null;
}

/** A step's id in both series (step N for players is step N for stringers). */
export function sameStep(id: string): string[] {
  for (const steps of Object.values(WELCOME_STEPS)) {
    const i = steps.findIndex((s) => s.id === id);
    if (i >= 0) return [WELCOME_STEPS.player[i].id, WELCOME_STEPS.stringer[i].id];
  }
  return [id];
}

const welcomeKey = (userId: number, step: string) => `welcome/${userId}/${step}`;

function common(user: User, list: "marketing" | "reminders") {
  return {
    firstName: user.firstName?.trim() || null,
    appUrl: emailConfig.appUrl,
    postalAddress: emailConfig.postalAddress,
    unsubscribe: { url: unsubscribeUrl(user.email, list), list },
    // The words follow the person's language; keys, schedules and opt-in checks never do.
    locale: emailLocale(user.locale),
  };
}

/** This week's tag ("Weekly · Thu 3 Dec") in the reader's language. English keeps the slot's own tag. */
function weeklyTag(slotTag: string, now: Date, locale: Locale) {
  if (locale === "en") return slotTag;
  return tr(locale).weekly.tag(formatDate(now, locale, emailConfig.timeZone, { weekday: "short", day: "numeric", month: "short" }));
}

/** Is hevini.com taking 10IS codes? (Then it's fair to tell free members what Pro gets them there.) */
function heviniOpen(store: CodeStore | null | undefined) {
  return store === undefined ? shopifyConfigured("member") : !!store?.has("member");
}

/** Someone's live hevini.com codes, as email links. Only free members hear what Pro gets them. */
function heviniFor(codes: DiscountCode[], user: User, campaign: string, open: boolean, welcomeOn = true): T.HeviniData {
  const mine = codes.filter((c) => c.userId === user.id && c.status === "live");
  const welcome = mine.find((c) => c.kind === "welcome");
  const member = mine.find((c) => c.kind === "member");
  return {
    code: welcome ? { code: welcome.code, href: shopLink(welcome.code, campaign) } : null,
    member: member ? { code: member.code, href: shopLink(member.code, campaign.replace("welcome", "member")) } : null,
    heviniOpen: open && user.tier === "free",
    codeComing: !welcomeOn && !welcome && user.tier === "free",
  };
}

async function renderWelcome(step: WelcomeStep, person: Person, hevini: T.HeviniData, now: Date): Promise<{ email: T.Rendered } | { skip: string }> {
  const { user, shop } = person;
  const data = {
    ...common(user, "marketing"),
    joined: formatDate(user.createdAt ?? new Date(), emailLocale(user.locale), emailConfig.timeZone, { day: "numeric", month: "long" }),
    ...hevini,
  };
  const shopInfo = shop ? { name: shop.name, slug: shop.slug } : null;
  switch (step.id) {
    case "player-welcome":
      return { email: T.playerWelcome(data) };
    case "player-add-racket": {
      const facts = await playerFacts(user);
      if (facts.racketCount > 0) return { skip: "already added a racket" };
      return { email: T.playerAddRacket(data) };
    }
    case "player-reminders": {
      const facts = await playerFacts(user);
      if (facts.hasJob && facts.remindersOn) return { skip: "reminders already set up" };
      return { email: T.playerReminders({ ...data, facts }) };
    }
    case "player-stringer": {
      const facts = await playerFacts(user);
      if (facts.bookings > 0) return { skip: "already booked through 10IS" };
      return { email: T.playerStringer({ ...data, facts }) };
    }
    case "stringer-welcome":
      return { email: T.stringerWelcome({ ...data, shop: shopInfo }) };
    case "stringer-share-link":
      return { email: T.stringerShareLink({ ...data, shop: shopInfo }) };
    case "stringer-walk-ins": {
      if (shop && (await shopWeek(shop, now)).walkIns > 0) return { skip: "already logging walk-ins" };
      return { email: T.stringerWalkIns({ ...data, shop: shopInfo }) };
    }
    case "stringer-own-bag": {
      const facts = await playerFacts(user);
      if (facts.racketCount > 0 && facts.hasJob && facts.remindersOn) return { skip: "own bag already set up" };
      return { email: T.stringerOwnBag({ ...data, shop: shopInfo, facts }) };
    }
  }
  return { skip: `unknown step ${step.id}` };
}

export async function runWelcomeSeries(opts: RunOpts = {}) {
  const o = resolve(opts);
  const since = new Date(Math.max(emailConfig.programStart.getTime(), o.now.getTime() - SERIES_DAYS * DAY));
  const recent = await db
    .select()
    .from(users)
    // Only people who asked for tips (the sign-up box) and haven't unsubscribed from everything.
    .where(and(eq(users.emailMarketing, true), isNull(users.unsubscribedAt), gte(users.createdAt, since), lte(users.createdAt, o.now)));
  const list = (await people(recent.filter((u) => o.deliverable(u.email)))).filter((p) => p.audience !== "none");
  const result = { candidates: 0, sent: 0, skipped: 0, failed: 0, waitingForCode: 0, dryRun: !o.send };
  if (!list.length) return result;

  const ids = list.map((p) => p.user.id);
  const ledger = await ledgerFor(ids, ["welcome"]);
  const handled = new Map<number, Set<string>>();
  for (const row of ledger) {
    if (retryable(row, o.now)) continue;
    if (!handled.has(row.userId)) handled.set(row.userId, new Set());
    // A step counts as done for both series: someone who opens a shop a minute after a player
    // welcome must not get the stringer welcome as well.
    for (const id of sameStep(row.template)) handled.get(row.userId)!.add(id);
  }
  const mailedRecently = await recentlyMailed(ids, new Date(o.now.getTime() - SPACING));

  const due: Array<{ person: Person; step: WelcomeStep }> = [];
  for (const person of list) {
    const step = dueStep(person.audience as "player" | "stringer", person.user.createdAt!, o.now, handled.get(person.user.id) ?? new Set());
    if (!step) continue;
    if (step.day > 0 && mailedRecently.has(person.user.id)) continue;
    due.push({ person, step });
  }
  result.candidates = due.length;
  if (!due.length) return result;

  // Every new sign-up gets their own one-time hevini.com code; push new ones to the store before emailing them.
  for (const { person, step } of due) {
    if (step.day === 0) await codeFor(person.user.id, person.audience as "player" | "stringer", o.now);
  }
  await syncCodes({ store: o.store, now: o.now, waitMs: o.codeWaitMs });
  const rows = await db.select().from(discountCodes).where(inArray(discountCodes.userId, ids));
  const storeOn = o.store === undefined ? shopifyConfigured("welcome") : !!o.store?.has("welcome");
  const open = heviniOpen(o.store);

  for (const { person, step } of due) {
    const user = person.user;
    const code = rows.find((r) => r.userId === user.id && r.kind === "welcome") ?? null;
    if (step.day === 0 && storeOn && code?.status !== "live" && o.now.getTime() - user.createdAt!.getTime() < CODE_WAIT) {
      result.waitingForCode++;
      continue;
    }
    const meta = { userId: user.id, kind: "welcome", template: step.id, dedupeKey: welcomeKey(user.id, step.id), now: o.now };
    const out = await renderWelcome(step, person, heviniFor(rows, user, step.id.endsWith("welcome") ? "10is-welcome" : "10is-welcome-reminder", open, storeOn), o.now);
    if ("skip" in out) {
      if (o.send) await recordSkip({ ...meta, reason: out.skip });
      result.skipped++;
      continue;
    }
    if (!o.send) {
      log(`would send ${step.id} to user ${user.id} (RESEND_API_KEY not set)`, "email");
      continue;
    }
    if (!(await stillOptedIn(user.id))) continue;
    const status = await sendOnce(o.send, meta, {
      to: user.email,
      subject: out.email.subject,
      html: out.email.html,
      text: out.email.text,
      headers: listUnsubscribeHeaders(user.email),
      tags: [
        { name: "category", value: "welcome" },
        { name: "step", value: step.id },
      ],
    });
    if (status === "sent") {
      result.sent++;
      await recordEmailEvent({ email: user.email, userId: user.id, kind: "sent", category: "marketing", source: step.id, at: o.now });
    }
    if (status === "failed") result.failed++;
    await pause(o.pauseMs);
  }
  return result;
}

// ─── Weekly email ───────────────────────────────────────────────────────────

/** Only rackets with reminders on, due within two weeks or overdue by up to eight (older than that, it's likely retired). */
export function worthMentioning(r: RacketHealth) {
  return r.remindersOn && r.daysLeft !== null && r.daysLeft <= 14 && r.daysLeft >= -56;
}

const weeklyKey = (userId: number, slot: string) => `weekly/${userId}/${slot}`;

async function favouriteStringer(userId: number) {
  const rows = await db
    .select({ name: savedStringers.stringerName, slug: shops.slug })
    .from(savedStringers)
    .leftJoin(shops, eq(shops.id, savedStringers.shopId))
    .where(eq(savedStringers.userId, userId))
    .orderBy(savedStringers.createdAt);
  const onTenis = rows.find((r) => r.slug);
  const pick = onTenis ?? rows[0];
  return pick ? { name: onTenis ? pick.name : pick.name, slug: pick.slug ?? null } : null;
}

/** Build this week's email for one person, or say why there's nothing worth sending. */
export async function buildWeekly(
  person: Person,
  now: Date,
  slot: { key: string; tag: string },
  hevini: Pick<T.HeviniData, "member" | "heviniOpen"> = { member: null, heviniOpen: false },
): Promise<{ email: T.Rendered } | { skip: string }> {
  const { user, shop } = person;
  const c = common(user, "marketing");
  const base = { ...c, tag: weeklyTag(slot.tag, now, c.locale), weekKey: slot.key, ...hevini };
  const rackets = await racketHealth(user.id, now);
  const due = rackets.filter(worthMentioning).sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));

  if (person.audience === "stringer" && shop) {
    const week = await shopWeek(shop, now);
    const busy = week.newBookings + week.finished + week.inQueue + week.customersDue > 0;
    if (!busy && !due.length) return { skip: "quiet week, nothing due" };
    return {
      email: T.stringerWeekly({ ...base, shop: { name: shop.name, slug: shop.slug, plan: shop.plan, currency: shop.currency, country: shop.country }, week, own: { rackets, due } }),
    };
  }
  if (!due.length) return { skip: rackets.length ? "no strings due within two weeks" : "no rackets" };
  return { email: T.playerWeekly({ ...base, rackets, due, stringer: await favouriteStringer(user.id) }) };
}

export async function runWeeklyEmail(opts: RunOpts = {}) {
  const o = resolve(opts);
  const slot = weeklySlot(o.now);
  const result = { slot: slot.key, due: slot.due || !!opts.forceWeekly, checked: 0, sent: 0, skipped: 0, failed: 0, dryRun: !o.send };
  if (!result.due) return result;

  // New members are in their welcome week; give them a few days before the weekly starts.
  const all = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.emailMarketing, true),
        isNull(users.unsubscribedAt),
        gte(users.createdAt, emailConfig.weeklyConsentFrom),
        lte(users.createdAt, new Date(o.now.getTime() - 3 * DAY)),
      ),
    );
  const list = (await people(all.filter((u) => o.deliverable(u.email)))).filter((p) => p.audience !== "none");
  if (!list.length) return result;
  const ids = list.map((p) => p.user.id);
  const ledger = await ledgerFor(ids, ["weekly"]);
  const handled = new Set(
    ledger.filter((r) => r.dedupeKey.endsWith(`/${slot.key}`) && !retryable(r, o.now)).map((r) => r.userId),
  );
  const mailedRecently = await recentlyMailed(ids, new Date(o.now.getTime() - SPACING));
  const memberCodes = await db
    .select()
    .from(discountCodes)
    .where(and(inArray(discountCodes.userId, ids), eq(discountCodes.kind, "member"), eq(discountCodes.status, "live")));
  const open = heviniOpen(o.store);

  for (const person of list) {
    const user = person.user;
    if (handled.has(user.id)) continue;
    result.checked++;
    const meta = { userId: user.id, kind: "weekly", template: person.audience === "stringer" && person.shop ? "stringer-weekly" : "player-weekly", dedupeKey: weeklyKey(user.id, slot.key), now: o.now };
    if (mailedRecently.has(user.id)) {
      if (o.send) await recordSkip({ ...meta, reason: "had another 10IS email in the last day" });
      result.skipped++;
      continue;
    }
    const { member, heviniOpen: upsell } = heviniFor(memberCodes, user, "10is-weekly", open);
    const out = await buildWeekly(person, o.now, slot, { member, heviniOpen: upsell });
    if ("skip" in out) {
      if (o.send) await recordSkip({ ...meta, reason: out.skip });
      result.skipped++;
      continue;
    }
    if (!o.send) {
      log(`would send ${meta.template} to user ${user.id} (RESEND_API_KEY not set)`, "email");
      continue;
    }
    if (!(await stillOptedIn(user.id))) continue;
    const status = await sendOnce(o.send, meta, {
      to: user.email,
      subject: out.email.subject,
      html: out.email.html,
      text: out.email.text,
      headers: listUnsubscribeHeaders(user.email),
      tags: [{ name: "category", value: "weekly" }],
    });
    if (status === "sent") {
      result.sent++;
      await recordEmailEvent({ email: user.email, userId: user.id, kind: "sent", category: "marketing", source: meta.template, at: o.now });
    }
    if (status === "failed") result.failed++;
    await pause(o.pauseMs);
  }
  return result;
}

// ─── Member code emails ─────────────────────────────────────────────────────

const perkKey = (userId: number, code: string) => `perk/${userId}/${code}`;

/**
 * Tell a member when their Hevini member code starts working: right after upgrading, when a
 * monthly plan unlocks it, when hevini.com switches codes on, or when a yearly code is replaced.
 * Part of what they paid for, so it goes out even if they've unsubscribed from marketing.
 */
export async function runMemberCodeEmails(opts: RunOpts = {}) {
  const o = resolve(opts);
  const result = { sent: 0, failed: 0, dryRun: !o.send };
  const fresh = await db
    .select({ code: discountCodes, user: users })
    .from(discountCodes)
    .innerJoin(users, eq(users.id, discountCodes.userId))
    .where(and(eq(discountCodes.kind, "member"), eq(discountCodes.status, "live"), gte(discountCodes.liveAt, new Date(o.now.getTime() - 3 * DAY))));
  const list = fresh.filter((r) => o.deliverable(r.user.email) && (r.user.tier === "pro" || r.user.tier === "club"));
  if (!list.length) return result;
  const ledger = await ledgerFor(list.map((r) => r.user.id), ["perk"]);
  const done = new Set(ledger.filter((r) => !retryable(r, o.now)).map((r) => r.dedupeKey));
  const earlier = await db
    .select({ userId: discountCodes.userId })
    .from(discountCodes)
    .where(and(eq(discountCodes.kind, "member"), inArray(discountCodes.status, ["revoking", "revoked"]), inArray(discountCodes.userId, list.map((r) => r.user.id))));
  for (const { code, user } of list) {
    const key = perkKey(user.id, code.code);
    if (done.has(key)) continue;
    // A replacement made while the old code was still live is a yearly renewal; anything else is a (re)start.
    const renewal = earlier.some((e) => e.userId === user.id) && !!user.paidSince && user.paidSince.getTime() < code.createdAt.getTime() - 300 * DAY;
    const email = T.memberCodeEmail({
      firstName: user.firstName?.trim() || null,
      appUrl: emailConfig.appUrl,
      postalAddress: emailConfig.postalAddress,
      plan: PLANS[user.tier as "pro" | "club"].name,
      member: { code: code.code, href: shopLink(code.code, "10is-member-code") },
      renewal,
    });
    if (!o.send) {
      log(`would send member-code to user ${user.id} (RESEND_API_KEY not set)`, "email");
      continue;
    }
    const status = await sendOnce(o.send, { userId: user.id, kind: "perk", template: "member-code", dedupeKey: key, now: o.now }, {
      to: user.email,
      subject: email.subject,
      html: email.html,
      text: email.text,
      tags: [{ name: "category", value: "member-code" }],
    });
    if (status === "sent") result.sent++;
    if (status === "failed") result.failed++;
    await pause(o.pauseMs);
  }
  return result;
}

// ─── Opening day: codes for everyone who joined before the shop opened ──────

const welcomeCodeKey = (userId: number, code: string) => `welcome-code/${userId}/${code}`;
/** How long after a code goes live we keep trying to email it (the daily spacing can hold it back a day or two). */
const CATCH_UP_DAYS = 7;

/**
 * The "opening soon" page promises everyone who joins 10IS a $10 hevini.com code on opening day.
 * Once the store takes codes, this makes sure every opted-in free member who joined since the
 * programme began has one, pushes them to the store, and emails the people whose welcome email
 * went out before their code worked. Safe to run every few minutes: the ledger sends each email once.
 */
export async function runWelcomeCodeCatchUp(opts: RunOpts = {}) {
  const o = resolve(opts);
  const result = { created: 0, sent: 0, skipped: 0, failed: 0, dryRun: !o.send };
  const storeOn = o.store === undefined ? shopifyConfigured("welcome") : !!o.store?.has("welcome");
  if (!storeOn) return result;

  const optedIn = await db
    .select()
    .from(users)
    .where(and(eq(users.emailMarketing, true), isNull(users.unsubscribedAt), eq(users.tier, "free"), gte(users.createdAt, emailConfig.programStart), lte(users.createdAt, o.now)));
  const list = (await people(optedIn.filter((u) => o.deliverable(u.email)))).filter((p) => p.audience !== "none");
  if (!list.length) return result;
  const ids = list.map((p) => p.user.id);

  // Anyone opted in without a code yet (their welcome went out before codes existed, or was missed) gets one.
  const existing = new Set(
    (await db.select({ userId: discountCodes.userId }).from(discountCodes).where(and(eq(discountCodes.kind, "welcome"), inArray(discountCodes.userId, ids)))).map((r) => r.userId),
  );
  for (const p of list) {
    if (existing.has(p.user.id)) continue;
    await codeFor(p.user.id, p.audience as "player" | "stringer", o.now);
    result.created++;
  }
  await syncCodes({ store: o.store, now: o.now, waitMs: o.codeWaitMs });

  // Email the code to people whose welcome email couldn't include it: it went live well after they joined.
  const codes = await db
    .select()
    .from(discountCodes)
    .where(and(eq(discountCodes.kind, "welcome"), eq(discountCodes.status, "live"), inArray(discountCodes.userId, ids), gte(discountCodes.liveAt, new Date(o.now.getTime() - CATCH_UP_DAYS * DAY))));
  const byUser = new Map(list.map((p) => [p.user.id, p.user]));
  const due = codes.filter((c) => {
    const u = byUser.get(c.userId!);
    return u && c.liveAt && c.liveAt.getTime() - u.createdAt!.getTime() > CODE_WAIT;
  });
  if (!due.length) return result;
  const ledger = await ledgerFor(due.map((c) => c.userId!), ["welcome-code", "welcome"]);
  const done = new Set(ledger.filter((r) => r.kind === "welcome-code" && !retryable(r, o.now)).map((r) => r.dedupeKey));
  // Welcome emails that show the code (day 0 and the day-11 reminder) sent after it went live already did this job.
  const CODE_STEPS = new Set(["player-welcome", "stringer-welcome", "player-stringer", "stringer-own-bag"]);
  const alreadyShown = new Set(
    ledger
      .filter((r) => r.kind === "welcome" && r.status === "sent" && CODE_STEPS.has(r.template) && r.sentAt)
      .filter((r) => {
        const c = due.find((d) => d.userId === r.userId);
        return !!c?.liveAt && r.sentAt!.getTime() >= c.liveAt.getTime();
      })
      .map((r) => r.userId),
  );
  const mailedRecently = await recentlyMailed(due.map((c) => c.userId!), new Date(o.now.getTime() - SPACING));

  for (const c of due) {
    const user = byUser.get(c.userId!)!;
    const key = welcomeCodeKey(user.id, c.code);
    if (done.has(key) || alreadyShown.has(user.id)) continue;
    // One marketing email a day: if they had another today, this one goes out on a later run.
    if (mailedRecently.has(user.id)) {
      result.skipped++;
      continue;
    }
    const email = T.welcomeCodeEmail({ ...common(user, "marketing"), code: { code: c.code, href: shopLink(c.code, "10is-opening-day") } });
    if (!o.send) {
      log(`would send welcome-code to user ${user.id} (RESEND_API_KEY not set)`, "email");
      continue;
    }
    if (!(await stillOptedIn(user.id))) continue;
    const status = await sendOnce(o.send, { userId: user.id, kind: "welcome-code", template: "welcome-code", dedupeKey: key, now: o.now }, {
      to: user.email,
      subject: email.subject,
      html: email.html,
      text: email.text,
      headers: listUnsubscribeHeaders(user.email),
      tags: [{ name: "category", value: "welcome-code" }],
    });
    if (status === "sent") {
      result.sent++;
      await recordEmailEvent({ email: user.email, userId: user.id, kind: "sent", category: "marketing", source: "welcome-code", at: o.now });
    }
    if (status === "failed") result.failed++;
    await pause(o.pauseMs);
  }
  return result;
}

// ─── Schedule ───────────────────────────────────────────────────────────────

let running: Promise<unknown> | null = null;

/** One full pass: welcome series, then the weekly email. Overlapping calls share the same run. */
export function runEmailProgram(opts: RunOpts = {}) {
  if (running) return running as Promise<Awaited<ReturnType<typeof runAll>>>;
  const p = runAll(opts).finally(() => {
    running = null;
  });
  running = p;
  return p;
}

async function runAll(opts: RunOpts) {
  // Member codes follow plans whatever the email switches say: a cancelled plan's code must stop working.
  // A problem here (Shopify down, a database hiccup) must never stop the welcome and weekly emails.
  const perks = await syncMemberPerks({ now: opts.now, store: opts.store, waitMs: opts.codeWaitMs, stripe: opts.store === undefined ? stripeOrNull() : null }).catch(
    (err) => (console.error("[perk] member code sync failed:", err), { failed: true as const }),
  );
  // The member-code email is part of a paid plan (a service email), so it isn't held for the marketing switches below.
  const memberCodes = await runMemberCodeEmails(opts).catch((err) => (console.error("[perk] member code emails failed:", err), { failed: true as const }));
  // A switch to pause the welcome series and weekly email without touching reminders, booking or member-code emails.
  if (process.env.EMAIL_PROGRAM_PAUSED === "1") return { paused: true as const, perks, memberCodes };
  // US law (CAN-SPAM) needs a postal address in every marketing email. No address, no marketing email.
  if (!emailConfig.postalAddress) {
    log("welcome and weekly emails paused: set COMPANY_POSTAL_ADDRESS", "email");
    return { paused: true as const, reason: "COMPANY_POSTAL_ADDRESS not set", perks, memberCodes };
  }
  const welcome = await runWelcomeSeries(opts);
  const openingDay = await runWelcomeCodeCatchUp(opts);
  const weekly = await runWeeklyEmail(opts);
  return { perks, memberCodes, welcome, openingDay, weekly };
}

const TICK = 5 * 60_000;

export function startEmailSchedule() {
  const tick = async () => {
    await track("emails", () => runEmailProgram()).catch((err) => console.error("[email] programme run failed:", err));
    await runEmailCheck().catch((err) => console.error("[ops] email check failed:", err));
  };
  setTimeout(tick, 90_000).unref();
  setInterval(tick, TICK).unref();
}

let kickTimer: NodeJS.Timeout | null = null;

/** Called right after a signup so the welcome email lands within a minute, not at the next tick. */
export function kickEmailProgram() {
  if (process.env.NODE_ENV !== "production" || kickTimer) return;
  // A short wait lets a new stringer's shop exist first, so they get the stringer welcome.
  kickTimer = setTimeout(() => {
    kickTimer = null;
    runEmailProgram().catch((err) => console.error("[email] programme run failed:", err));
  }, 45_000);
  kickTimer.unref();
}
