import { and, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "../db";
import { bookings, brands, savedRackets, savedStringers, shops, stringJobs, type Shop, type User } from "@shared/schema";
import { describeDaysLeft, reminderState, type ReminderStatus } from "@shared/reminders";

/** Who an email is for. Brand managers aren't players or stringers, so they get neither series. */
export type Audience = "player" | "stringer" | "none";

export interface Person {
  user: User;
  audience: Audience;
  shop: Shop | null;
}

/**
 * Work out each person's audience. Owning a shop makes you a stringer; so does signing up
 * from the "list your shop" page (the shop may not exist yet when the welcome goes out).
 * Demo accounts and brand managers get nothing.
 */
export async function people(list: User[]): Promise<Person[]> {
  if (!list.length) return [];
  const ids = list.map((u) => u.id);
  const [shopRows, brandRows] = await Promise.all([
    db.select().from(shops).where(inArray(shops.ownerUserId, ids)),
    db.select({ ownerUserId: brands.ownerUserId, isDemo: brands.isDemo }).from(brands).where(inArray(brands.ownerUserId, ids)),
  ]);
  const shopBy = new Map(shopRows.map((s) => [s.ownerUserId, s]));
  const brandBy = new Map(brandRows.map((b) => [b.ownerUserId!, b]));
  return list.map((user) => {
    const shop = shopBy.get(user.id) ?? null;
    const brand = brandBy.get(user.id);
    let audience: Audience = "player";
    if (shop?.isDemo || brand?.isDemo) audience = "none";
    else if (shop) audience = "stringer";
    else if (brand || user.signupIntent === "brand") audience = "none";
    else if (user.signupIntent === "stringer") audience = "stringer";
    return { user, audience, shop };
  });
}

export interface RacketHealth {
  id: number;
  name: string;
  detail: string | null;
  status: ReminderStatus;
  daysLeft: number | null;
  freshness: number;
  label: string;
  remindersOn: boolean;
  strungAt: Date | null;
}

/** Every racket in someone's bag with how much life its strings have left. */
export async function racketHealth(userId: number, now: Date): Promise<RacketHealth[]> {
  const rackets = await db.select().from(savedRackets).where(eq(savedRackets.userId, userId)).orderBy(savedRackets.createdAt);
  if (!rackets.length) return [];
  const jobs = await db
    .select()
    .from(stringJobs)
    .where(and(eq(stringJobs.userId, userId), inArray(stringJobs.savedRacketId, rackets.map((r) => r.id))))
    .orderBy(desc(stringJobs.strungAt), desc(stringJobs.id));
  const latest = new Map<number, (typeof jobs)[number]>();
  for (const j of jobs) if (!latest.has(j.savedRacketId)) latest.set(j.savedRacketId, j);
  return rackets.map((r) => {
    const job = latest.get(r.id);
    const state = reminderState(
      { hoursPerWeek: r.hoursPerWeek, restringIntervalDays: r.restringIntervalDays, mains: job?.mains, crosses: job?.crosses, lastStrungAt: job?.strungAt ?? null },
      now,
    );
    const frame = [r.brand, r.model].filter(Boolean).join(" ");
    const strings = job ? [job.mains, job.crosses && job.crosses !== job.mains ? job.crosses : null].filter(Boolean).join(" / ") : "";
    const detail = [frame && frame !== r.nickname ? frame : null, strings || null].filter(Boolean).join(" · ") || null;
    return {
      id: r.id,
      name: r.nickname,
      detail,
      status: state.status,
      daysLeft: state.daysLeft,
      freshness: state.freshness,
      label: state.status === "never" ? "No restring logged" : state.status === "fresh" ? `${Math.round(state.freshness * 100)}% left` : describeDaysLeft(state.daysLeft),
      remindersOn: r.reminderEnabled,
      strungAt: job?.strungAt ?? null,
    };
  });
}

export interface PlayerFacts {
  racketCount: number;
  hasJob: boolean;
  remindersOn: boolean;
  hasStringer: boolean;
  bookings: number;
}

export async function playerFacts(user: User): Promise<PlayerFacts> {
  const [[r], [j], [s], [b]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(savedRackets).where(eq(savedRackets.userId, user.id)),
    db.select({ n: sql<number>`count(*)::int` }).from(stringJobs).where(eq(stringJobs.userId, user.id)),
    db.select({ n: sql<number>`count(*)::int` }).from(savedStringers).where(eq(savedStringers.userId, user.id)),
    db.select({ n: sql<number>`count(*)::int` }).from(bookings).where(eq(bookings.playerUserId, user.id)),
  ]);
  return { racketCount: r.n, hasJob: j.n > 0, remindersOn: user.reminderEnabled, hasStringer: s.n > 0, bookings: b.n };
}

export interface ShopWeek {
  newBookings: number;
  finished: number;
  revenueCents: number;
  waiting: number;
  inQueue: number;
  customersDue: number;
  walkIns: number;
  allTimeBookings: number;
}

const OPEN = ["requested", "accepted", "in_progress"] as const;

/** A shop's last seven days, plus what's coming. Counts only: no customer names leave the dashboard. */
export async function shopWeek(shop: Shop, now: Date): Promise<ShopWeek> {
  const weekAgoDate = new Date(now.getTime() - 7 * 86_400_000);
  // Raw sql`` values skip Drizzle's date encoding; pass UTC text so a non-UTC server can't shift the window.
  const weekAgo = weekAgoDate.toISOString();
  const mine = eq(bookings.shopId, shop.id);
  const [[week], [open], [all]] = await Promise.all([
    db
      .select({
        newBookings: sql<number>`count(*) filter (where ${bookings.createdAt} >= ${weekAgo})::int`,
        finished: sql<number>`count(*) filter (where ${bookings.status} in ('ready','collected') and ${bookings.updatedAt} >= ${weekAgo})::int`,
        revenueCents: sql<number>`coalesce(sum(${bookings.priceCents}) filter (where ${bookings.status} in ('ready','collected') and ${bookings.updatedAt} >= ${weekAgo}),0)::int`,
      })
      .from(bookings)
      .where(and(mine, gte(bookings.updatedAt, weekAgoDate))),
    db
      .select({
        waiting: sql<number>`count(*) filter (where ${bookings.status} = 'requested')::int`,
        inQueue: sql<number>`count(*)::int`,
      })
      .from(bookings)
      .where(and(mine, inArray(bookings.status, [...OPEN]))),
    db
      .select({
        all: sql<number>`count(*)::int`,
        walkIns: sql<number>`count(*) filter (where ${bookings.source} = 'walk-in')::int`,
      })
      .from(bookings)
      .where(mine),
  ]);
  return {
    newBookings: week?.newBookings ?? 0,
    finished: week?.finished ?? 0,
    revenueCents: week?.revenueCents ?? 0,
    waiting: open?.waiting ?? 0,
    inQueue: open?.inQueue ?? 0,
    customersDue: await customersDue(shop.id, now),
    walkIns: all?.walkIns ?? 0,
    allTimeBookings: all?.all ?? 0,
  };
}

/** Rackets this shop strung last whose strings are due within two weeks. */
async function customersDue(shopId: number, now: Date): Promise<number> {
  const linked = await db
    .select({ racketId: bookings.savedRacketId })
    .from(bookings)
    .where(and(eq(bookings.shopId, shopId), isNotNull(bookings.savedRacketId), inArray(bookings.status, ["ready", "collected"])));
  const ids = Array.from(new Set(linked.map((l) => l.racketId!)));
  if (!ids.length) return 0;
  const [rackets, jobs] = await Promise.all([
    db.select().from(savedRackets).where(inArray(savedRackets.id, ids)),
    db
      .select({ j: stringJobs, shopId: bookings.shopId })
      .from(stringJobs)
      .leftJoin(bookings, eq(bookings.id, stringJobs.bookingId))
      .where(inArray(stringJobs.savedRacketId, ids))
      .orderBy(desc(stringJobs.strungAt), desc(stringJobs.id)),
  ]);
  const latest = new Map<number, (typeof jobs)[number]>();
  for (const row of jobs) if (!latest.has(row.j.savedRacketId)) latest.set(row.j.savedRacketId, row);
  const players = new Set<number>();
  for (const r of rackets) {
    const last = latest.get(r.id);
    if (!last || last.shopId !== shopId || !r.reminderEnabled) continue;
    const s = reminderState(
      { hoursPerWeek: r.hoursPerWeek, restringIntervalDays: r.restringIntervalDays, mains: last.j.mains, crosses: last.j.crosses, lastStrungAt: last.j.strungAt },
      now,
    );
    if (s.daysLeft !== null && s.daysLeft <= 14 && s.daysLeft >= -28) players.add(r.userId);
  }
  return players.size;
}
