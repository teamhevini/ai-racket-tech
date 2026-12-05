import {
  activityEvents,
  bookings,
  brands,
  emailEvents,
  planEvents,
  recommendationRuns,
  savedRackets,
  shops,
  stringJobs,
  users,
  type BookingStatus,
  type BrandKind,
} from "@shared/schema";
import { bucketStart, bucketsBetween, isoDay, type Bucket } from "@shared/admin-range";
import { db } from "../db";
import { listMrrCents, planLabel, type PlanSubject } from "../plan-events";

/**
 * One read of everything the command centre counts, so every section computes from
 * the same snapshot and the numbers on different pages agree with each other.
 *
 * Deliberately narrow: only the columns the dashboard needs are selected. Password
 * hashes, Stripe ids and payment details are never read here, so they cannot leak.
 *
 * Loaded into memory and computed in JS. That is fast and easy to verify at 10IS's
 * size (thousands of rows); past ~100k rows, move the heavy series to SQL rollups.
 */

export type AccountType = "player" | "stringer" | "string_brand" | "racket_brand" | "retailer";
export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  player: "Player",
  stringer: "Stringer / shop",
  string_brand: "String brand",
  racket_brand: "Racket brand",
  retailer: "Retailer",
};

export interface FactUser {
  id: number;
  email: string;
  name: string;
  createdAt: Date;
  isAdmin: boolean;
  /** Example.com accounts seeded on previews and in tests. */
  demo: boolean;
  accountType: AccountType;
  /** Player tier, kept even for business owners (they're players too). */
  tier: "free" | "pro" | "club";
  hasSubscription: boolean;
  hasPassword: boolean;
  shopId: number | null;
  brandId: number | null;
  /** The plan that pays: the business plan for owners, the player tier otherwise. */
  plan: string;
  planSubject: PlanSubject;
  planLabel: string;
  homeCity: string | null;
  homeState: string | null;
  homeZip: string | null;
  locationSource: string | null;
  emailMarketing: boolean;
  reminderEnabled: boolean;
  unsubscribedAt: Date | null;
  lastSeenAt: Date | null;
  /** First-touch utm_* labels from signup (cleaned, lowercase). Null when they came direct. */
  signupSource: string | null;
  signupMedium: string | null;
  signupCampaign: string | null;
}

export interface FactShop {
  id: number;
  ownerUserId: number;
  name: string;
  slug: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  plan: "free" | "pro";
  hasSubscription: boolean;
  acceptingBookings: boolean;
  demo: boolean;
  createdAt: Date;
}

export interface FactBrand {
  id: number;
  ownerUserId: number | null;
  name: string;
  kind: BrandKind;
  plan: "free" | "insights" | "partner";
  hasSubscription: boolean;
  claimed: boolean;
  demo: boolean;
  createdAt: Date;
}

export interface FactRun { id: number; userId: number | null; confidence: string; at: Date }
export interface FactBooking {
  id: number;
  shopId: number;
  playerUserId: number | null;
  status: BookingStatus;
  priceCents: number | null;
  source: string;
  at: Date;
  dropOffAt: Date;
  /** When the status log says it was collected, if it was. */
  collectedAt: Date | null;
}
export interface FactRacket { id: number; userId: number; reminderEnabled: boolean; at: Date }
export interface FactJob { id: number; userId: number; bookingId: number | null; at: Date }
export interface FactActivity { id: number; userId: number | null; kind: string; city: string | null; state: string | null; zip: string | null; at: Date }
export interface FactPlanEvent {
  id: number;
  subjectType: PlanSubject;
  subjectId: number;
  userId: number | null;
  fromPlan: string;
  toPlan: string;
  mrrCents: number;
  interval: string | null;
  source: string;
  at: Date;
}
export interface FactEmail { id: number; email: string; userId: number | null; kind: string; category: string; source: string | null; at: Date }

export interface Facts {
  loadedAt: Date;
  users: FactUser[];
  /** Everyone except 10IS admins: the people the business metrics are about. */
  customers: FactUser[];
  userById: Map<number, FactUser>;
  adminIds: Set<number>;
  shops: FactShop[];
  brands: FactBrand[];
  runs: FactRun[];
  bookings: FactBooking[];
  rackets: FactRacket[];
  jobs: FactJob[];
  activity: FactActivity[];
  planEvents: FactPlanEvent[];
  emailEvents: FactEmail[];
  /** Earliest timestamp in the data, for "All time". */
  earliest: Date;
}

const d = (v: Date | string | null | undefined, fallback = new Date(0)) => (v ? new Date(v) : fallback);

async function load(): Promise<Facts> {
  const [u, s, b, r, bk, rk, j, a, pe, ee] = await Promise.all([
    db
      .select({
        id: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
        tier: users.tier,
        isAdmin: users.isAdmin,
        createdAt: users.createdAt,
        // Booleans only: whether these are set, never their values.
        hasSub: users.stripeSubscriptionId,
        hasPw: users.passwordHash,
        homeCity: users.homeCity,
        homeState: users.homeState,
        homeZip: users.homeZip,
        locationSource: users.locationSource,
        emailMarketing: users.emailMarketing,
        reminderEnabled: users.reminderEnabled,
        unsubscribedAt: users.unsubscribedAt,
        lastSeenAt: users.lastSeenAt,
        signupSource: users.signupSource,
        signupMedium: users.signupMedium,
        signupCampaign: users.signupCampaign,
      })
      .from(users),
    db
      .select({
        id: shops.id,
        ownerUserId: shops.ownerUserId,
        name: shops.name,
        slug: shops.slug,
        city: shops.city,
        state: shops.state,
        zip: shops.zip,
        plan: shops.plan,
        hasSub: shops.stripeSubscriptionId,
        acceptingBookings: shops.acceptingBookings,
        isDemo: shops.isDemo,
        createdAt: shops.createdAt,
      })
      .from(shops),
    db
      .select({
        id: brands.id,
        ownerUserId: brands.ownerUserId,
        name: brands.name,
        kind: brands.kind,
        plan: brands.plan,
        hasSub: brands.stripeSubscriptionId,
        claimed: brands.claimed,
        isDemo: brands.isDemo,
        createdAt: brands.createdAt,
      })
      .from(brands),
    db.select({ id: recommendationRuns.id, userId: recommendationRuns.userId, confidence: recommendationRuns.confidence, at: recommendationRuns.createdAt, sessionId: recommendationRuns.sessionId }).from(recommendationRuns),
    db
      .select({
        id: bookings.id,
        shopId: bookings.shopId,
        playerUserId: bookings.playerUserId,
        status: bookings.status,
        priceCents: bookings.priceCents,
        source: bookings.source,
        at: bookings.createdAt,
        dropOffAt: bookings.dropOffAt,
        statusLog: bookings.statusLog,
      })
      .from(bookings),
    db.select({ id: savedRackets.id, userId: savedRackets.userId, reminderEnabled: savedRackets.reminderEnabled, at: savedRackets.createdAt }).from(savedRackets),
    db.select({ id: stringJobs.id, userId: stringJobs.userId, bookingId: stringJobs.bookingId, at: stringJobs.createdAt }).from(stringJobs),
    db
      .select({ id: activityEvents.id, userId: activityEvents.userId, kind: activityEvents.kind, city: activityEvents.city, state: activityEvents.state, zip: activityEvents.zip, at: activityEvents.createdAt })
      .from(activityEvents),
    db.select().from(planEvents),
    db.select({ id: emailEvents.id, email: emailEvents.email, userId: emailEvents.userId, kind: emailEvents.kind, category: emailEvents.category, source: emailEvents.source, at: emailEvents.createdAt }).from(emailEvents),
  ]);

  const shopByOwner = new Map(s.map((x) => [x.ownerUserId, x]));
  const brandByOwner = new Map(b.filter((x) => x.ownerUserId).map((x) => [x.ownerUserId!, x]));

  const factUsers: FactUser[] = u.map((x) => {
    const shop = shopByOwner.get(x.id);
    const brand = brandByOwner.get(x.id);
    const accountType: AccountType = shop
      ? "stringer"
      : brand
        ? brand.kind === "retailer"
          ? "retailer"
          : brand.kind === "racket"
            ? "racket_brand"
            : "string_brand"
        : "player";
    const planSubject: PlanSubject = shop ? "shop" : brand ? "brand" : "user";
    const plan = shop ? shop.plan : brand ? brand.plan : x.tier;
    return {
      id: x.id,
      email: x.email,
      name: [x.firstName, x.lastName].filter(Boolean).join(" ") || x.email.split("@")[0],
      createdAt: d(x.createdAt),
      isAdmin: x.isAdmin,
      demo: x.email.endsWith("@example.com"),
      accountType,
      tier: x.tier,
      hasSubscription: !!x.hasSub,
      hasPassword: !!x.hasPw,
      shopId: shop?.id ?? null,
      brandId: brand?.id ?? null,
      plan,
      planSubject,
      planLabel: planLabel(planSubject, plan),
      homeCity: x.homeCity,
      homeState: x.homeState,
      homeZip: x.homeZip,
      locationSource: x.locationSource,
      emailMarketing: x.emailMarketing,
      reminderEnabled: x.reminderEnabled,
      unsubscribedAt: x.unsubscribedAt ? new Date(x.unsubscribedAt) : null,
      lastSeenAt: x.lastSeenAt ? new Date(x.lastSeenAt) : null,
      signupSource: x.signupSource,
      signupMedium: x.signupMedium,
      signupCampaign: x.signupCampaign,
    };
  });

  const facts: Facts = {
    loadedAt: new Date(),
    users: factUsers,
    customers: factUsers.filter((x) => !x.isAdmin),
    userById: new Map(factUsers.map((x) => [x.id, x])),
    adminIds: new Set(factUsers.filter((x) => x.isAdmin).map((x) => x.id)),
    shops: s.map((x) => ({
      id: x.id,
      ownerUserId: x.ownerUserId,
      name: x.name,
      slug: x.slug,
      city: x.city,
      state: x.state,
      zip: x.zip,
      plan: x.plan,
      hasSubscription: !!x.hasSub,
      acceptingBookings: x.acceptingBookings,
      demo: x.isDemo,
      createdAt: d(x.createdAt),
    })),
    brands: b.map((x) => ({
      id: x.id,
      ownerUserId: x.ownerUserId,
      name: x.name,
      kind: x.kind,
      plan: x.plan,
      hasSubscription: !!x.hasSub,
      claimed: x.claimed,
      demo: x.isDemo,
      createdAt: d(x.createdAt),
    })),
    runs: r.map((x) => ({ id: x.id, userId: x.userId, confidence: x.confidence, at: d(x.at) })),
    bookings: bk.map(({ statusLog, ...x }) => {
      const c = (statusLog ?? []).find((e) => e.status === "collected");
      return { ...x, at: d(x.at), dropOffAt: d(x.dropOffAt), collectedAt: c ? new Date(c.at) : null };
    }),
    rackets: rk.map((x) => ({ ...x, at: d(x.at) })),
    jobs: j.map((x) => ({ ...x, at: d(x.at) })),
    activity: a.map((x) => ({ ...x, at: d(x.at) })),
    planEvents: pe.map((x) => ({ ...x, subjectType: x.subjectType as PlanSubject, at: d(x.createdAt) })),
    emailEvents: ee.map((x) => ({ ...x, at: d(x.at) })),
    earliest: new Date(),
  };
  // Plans that predate the plan log (v1 buyers, launch-week upgrades) get a virtual
  // opening event at signup so MRR replays include them. Nothing is written back.
  const logged = new Set(facts.planEvents.map((e) => `${e.subjectType}:${e.subjectId}`));
  let vid = -1;
  const baseline = (subjectType: PlanSubject, subjectId: number, userId: number | null, toPlan: string, at: Date, recurring: boolean) => {
    if (logged.has(`${subjectType}:${subjectId}`)) return;
    facts.planEvents.push({
      id: vid--,
      subjectType,
      subjectId,
      userId,
      fromPlan: "free",
      toPlan,
      // Without a subscription a paid player tier is a one-off (lifetime) purchase: no MRR.
      mrrCents: recurring ? listMrrCents(subjectType, toPlan, "month") : 0,
      interval: recurring ? "month" : "lifetime",
      source: "baseline",
      at,
    });
  };
  for (const x of facts.users) if (x.tier !== "free" && !x.isAdmin) baseline("user", x.id, x.id, x.tier, x.createdAt, x.hasSubscription);
  for (const x of facts.shops) if (x.plan !== "free") baseline("shop", x.id, x.ownerUserId, x.plan, x.createdAt, true);
  for (const x of facts.brands) if (x.plan !== "free") baseline("brand", x.id, x.ownerUserId, x.plan, x.createdAt, true);

  // "All time" starts at the first signup, not at the first catalogue row.
  const firsts = facts.customers.map((x) => x.createdAt.getTime()).filter((t) => t > 0);
  facts.earliest = new Date(firsts.length ? Math.min(...firsts) : Date.now());
  return facts;
}

// A short cache so the five requests a page makes share one snapshot.
let cached: { at: number; p: Promise<Facts> } | null = null;
export function loadFacts(opts: { fresh?: boolean } = {}): Promise<Facts> {
  if (!opts.fresh && cached && Date.now() - cached.at < 15_000) return cached.p;
  const p = load();
  cached = { at: Date.now(), p };
  p.catch(() => {
    cached = null;
  });
  return p;
}
/** Tests write rows and read straight back. */
export function invalidateFacts() {
  cached = null;
}

// ─── Helpers shared by every section ────────────────────────────────────────

export const inRange = (t: Date, from: Date, to: Date) => t >= from && t < to;
export const countIn = <T extends { at: Date }>(rows: T[], from: Date, to: Date) => rows.reduce((n, r) => n + (inRange(r.at, from, to) ? 1 : 0), 0);

/** Counts per bucket, aligned to bucketsBetween(from, to). */
export function series<T>(rows: T[], at: (r: T) => Date, from: Date, to: Date, bucket: Bucket, weight: (r: T) => number = () => 1) {
  const keys = bucketsBetween(from, to, bucket);
  const idx = new Map(keys.map((k, i) => [k.getTime(), i]));
  const values = new Array(keys.length).fill(0);
  for (const r of rows) {
    const t = at(r);
    if (!inRange(t, from, to)) continue;
    const i = idx.get(bucketStart(t, bucket).getTime());
    if (i !== undefined) values[i] += weight(r);
  }
  return keys.map((k, i) => ({ t: isoDay(k), v: values[i] }));
}

/** Running total per bucket (e.g. total signups to date). */
export function cumulative<T>(rows: T[], at: (r: T) => Date, from: Date, to: Date, bucket: Bucket) {
  const before = rows.filter((r) => at(r) < from).length;
  let run = before;
  return series(rows, at, from, to, bucket).map((p) => ({ t: p.t, v: (run += p.v) }));
}

/**
 * Every moment a customer did something, keyed by user. Draws on the core tables
 * (so history from before this dashboard existed counts) plus the activity log.
 * Admin activity is left out.
 */
export function activityTimes(f: Facts): Array<{ userId: number; at: Date }> {
  const out: Array<{ userId: number; at: Date }> = [];
  const push = (userId: number | null | undefined, at: Date) => {
    if (userId && !f.adminIds.has(userId) && f.userById.has(userId)) out.push({ userId, at });
  };
  for (const r of f.runs) push(r.userId, r.at);
  for (const b of f.bookings) push(b.playerUserId, b.at);
  for (const r of f.rackets) push(r.userId, r.at);
  for (const j of f.jobs) push(j.userId, j.at);
  for (const a of f.activity) push(a.userId, a.at);
  for (const u of f.customers) {
    push(u.id, u.createdAt);
    if (u.lastSeenAt) push(u.id, u.lastSeenAt);
  }
  // Stringers are active when bookings land in their queue.
  const shopOwner = new Map(f.shops.map((s) => [s.id, s.ownerUserId]));
  for (const b of f.bookings) push(shopOwner.get(b.shopId), b.at);
  return out;
}

/** Stringer searches by customers and signed-out visitors (10IS admins' own searches don't count). */
export const customerSearches = (f: Facts) => f.activity.filter((a) => a.kind === "stringer_search" && (!a.userId || !f.adminIds.has(a.userId)));
/** Rackets saved by customers. */
export const customerRackets = (f: Facts) => f.rackets.filter((r) => !f.adminIds.has(r.userId));

/** Distinct customers active in [from, to). */
export function activeUsers(times: Array<{ userId: number; at: Date }>, from: Date, to: Date): Set<number> {
  const s = new Set<number>();
  for (const t of times) if (inRange(t.at, from, to)) s.add(t.userId);
  return s;
}

/** The plan each subject was on at an instant: subject key → latest plan event. */
export function plansAt(f: Facts, at: Date): Map<string, FactPlanEvent> {
  const latest = new Map<string, FactPlanEvent>();
  for (const e of f.planEvents) {
    if (e.at > at) continue;
    const k = `${e.subjectType}:${e.subjectId}`;
    const prev = latest.get(k);
    if (!prev || e.at > prev.at || (e.at.getTime() === prev.at.getTime() && e.id > prev.id)) latest.set(k, e);
  }
  return latest;
}

/** Accounts (players, shops, brands) paying a recurring plan at an instant. */
export function payingSubjects(f: Facts, at: Date): number {
  let n = 0;
  for (const e of plansAt(f, at).values()) if (e.mrrCents > 0) n++;
  return n;
}

/** MRR in cents at an instant, replayed from plan events (the in-app record). */
export function mrrAt(f: Facts, at: Date): number {
  const latest = new Map<string, FactPlanEvent>();
  for (const e of f.planEvents) {
    if (e.at > at) continue;
    const k = `${e.subjectType}:${e.subjectId}`;
    const prev = latest.get(k);
    if (!prev || e.at > prev.at || (e.at.getTime() === prev.at.getTime() && e.id > prev.id)) latest.set(k, e);
  }
  let sum = 0;
  for (const e of latest.values()) sum += e.mrrCents;
  return sum;
}

export const DAY_MS = 86_400_000;
