import { createHash, randomBytes } from "crypto";
import type { Request } from "express";
import { and, desc, eq, gte, isNull, lt, ne, sql } from "drizzle-orm";
import { sitePageViews, siteVisits, users, visitSalts, type SiteVisit } from "@shared/schema";
import { pageKey } from "@shared/site-pages";
import { db } from "../db";
import { browserOf, countryOfZone, deviceOf, isBot, sourceOf } from "./classify";

/**
 * Counts visits to the public site without cookies.
 *
 * A visitor is a hash of their IP address and browser with a random salt that lasts one UTC day.
 * The IP is used for that hash and then dropped; it is never stored or logged. Once the salt is
 * deleted the hash can't be worked out again, so a person is new every day.
 */

const MINUTE = 60_000;
const DAY = 86_400_000;
/** A visit ends after this long away. */
export const VISIT_GAP = 30 * MINUTE;
/** Yesterday's salt is kept this long, so a visit that crosses midnight stays one visit. */
const SALT_GRACE = 60 * MINUTE;
/** The browser reports time at least once a minute, so a bigger claim is wrong. */
const MAX_PING_SECONDS = 90;

export interface Who {
  ip: string;
  ua: string;
  now: Date;
}
export interface Hit {
  kind: "view" | "time";
  path?: string;
  seconds?: number;
  referrer?: string;
  utm?: unknown;
  timeZone?: string;
  touch?: boolean;
  webdriver?: boolean;
  /** This device has been used to log in to Admin. */
  team?: boolean;
  signedIn?: boolean;
  isAdmin?: boolean;
  acceptLanguage?: string;
  ownHost?: string;
}

/** Railway puts the visitor's own address in X-Real-IP; X-Forwarded-For can end in one of its own machines. */
export const ipOf = (req: Request) => req.get("x-real-ip")?.slice(0, 64) || req.ip || "";
export const whoOf = (req: Request, now = new Date()): Who => ({ ip: ipOf(req), ua: (req.get("user-agent") ?? "").slice(0, 500), now });

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

// ─── Salts ──────────────────────────────────────────────────────────────────

const salts = new Map<string, string>();
/** Today's salt is made on first use. An older day's is only returned if it still exists. */
async function saltFor(day: string, create: boolean): Promise<string | null> {
  const known = salts.get(day);
  if (known) return known;
  if (create) await db.insert(visitSalts).values({ day, salt: randomBytes(32).toString("hex") }).onConflictDoNothing();
  const [row] = await db.select().from(visitSalts).where(eq(visitSalts.day, day));
  if (row) salts.set(day, row.salt);
  return row?.salt ?? null;
}

/** Deletes every salt that is no longer needed. Runs every few minutes, so a quiet day can't keep one alive. */
export async function dropOldSalts(now = new Date()): Promise<void> {
  const oldest = dayOf(new Date(now.getTime() - SALT_GRACE));
  for (const d of salts.keys()) if (d < oldest) salts.delete(d);
  await db.delete(visitSalts).where(lt(visitSalts.day, oldest));
}
export function startVisitCleanup() {
  const run = () => dropOldSalts().catch((err) => console.error("[visits] salt cleanup failed:", err));
  void run();
  setInterval(run, 10 * MINUTE).unref();
}

async function keyOn(day: string, who: Who, create = false): Promise<string | null> {
  const salt = await saltFor(day, create);
  return salt && createHash("sha256").update(`${salt}|${who.ip}|${who.ua}`).digest("hex").slice(0, 32);
}

// ─── One visitor at a time ──────────────────────────────────────────────────

/** Two quick messages from one browser must not open two visits. */
const queue = new Map<string, Promise<unknown>>();
async function inTurn<T>(who: Who, work: () => Promise<T>): Promise<T> {
  const id = `${who.ip}|${who.ua}`;
  const mine = (queue.get(id) ?? Promise.resolve()).catch(() => {}).then(work);
  queue.set(id, mine);
  try {
    return await mine;
  } finally {
    if (queue.get(id) === mine) queue.delete(id);
  }
}

/** The visit this browser is in the middle of, if any, and its key for today. */
async function current(who: Who): Promise<{ key: string; visit: SiteVisit | undefined }> {
  const key = (await keyOn(dayOf(who.now), who, true))!;
  const since = new Date(who.now.getTime() - VISIT_GAP);
  const find = async (k: string) => (await db.select().from(siteVisits).where(and(eq(siteVisits.visitorKey, k), gte(siteVisits.lastSeenAt, since))).orderBy(desc(siteVisits.lastSeenAt), desc(siteVisits.id)).limit(1))[0];
  let visit = await find(key);
  // Just after midnight the key has changed: look for a visit that started yesterday.
  if (!visit && who.now.getTime() % DAY < VISIT_GAP) {
    const before = await keyOn(dayOf(new Date(who.now.getTime() - DAY)), who);
    if (before) visit = await find(before);
  }
  return { key: visit?.visitorKey ?? key, visit };
}

// ─── Recording ──────────────────────────────────────────────────────────────

export async function recordHit(who: Who, hit: Hit): Promise<void> {
  const page = hit.kind === "view" ? pageKey(hit.path ?? "/") : null;
  const team = !!(hit.team || hit.isAdmin);
  if (hit.kind === "view" && !page) return;
  await inTurn(who, async () => {
    const { key, visit } = await current(who);
    // Our own device: everything it did today comes out of the numbers, including before the log-in.
    if (team) await db.update(siteVisits).set({ excluded: "team" }).where(and(eq(siteVisits.visitorKey, key), isNull(siteVisits.excluded)));

    if (hit.kind === "time") {
      if (!visit) return;
      const passed = Math.max(0, (who.now.getTime() - visit.lastSeenAt.getTime()) / 1000);
      const add = Math.round(Math.max(0, Math.min(hit.seconds ?? 0, MAX_PING_SECONDS, passed + 5)));
      await db.update(siteVisits).set({ seconds: sql`${siteVisits.seconds} + ${add}`, lastSeenAt: who.now }).where(eq(siteVisits.id, visit.id));
      return;
    }

    let source = sourceOf({ referrer: hit.referrer, utm: hit.utm, ua: who.ua, ownHost: hit.ownHost ?? "" });
    // Opening a different tagged link starts a new visit, so every ad and post gets its own credit.
    const newLink = source.type === "link" && !!visit && (visit.sourceType !== "link" || visit.source !== source.label || visit.sourceDetail !== source.detail);
    const setup = page === "setup";
    let id = visit?.id;
    if (visit && !newLink) {
      await db
        .update(siteVisits)
        .set({
          pageViews: sql`${siteVisits.pageViews} + 1`,
          exitPage: page!,
          lastSeenAt: who.now,
          ...(setup ? { setupStarted: true } : {}),
          ...(hit.signedIn ? { signedIn: true } : {}),
        })
        .where(eq(siteVisits.id, visit.id));
    } else {
      if (source.type === "direct") {
        // Back after a break: keep what first brought them today.
        const [first] = await db.select().from(siteVisits).where(and(eq(siteVisits.visitorKey, key), ne(siteVisits.sourceType, "direct"))).orderBy(desc(siteVisits.startedAt)).limit(1);
        if (first) source = { type: first.sourceType as typeof source.type, label: first.source, detail: first.sourceDetail };
      }
      const excluded = isBot(who.ua, { webdriver: hit.webdriver, acceptLanguage: hit.acceptLanguage }) ? "bot" : team ? "team" : null;
      const [row] = await db
        .insert(siteVisits)
        .values({
          visitorKey: key,
          startedAt: who.now,
          lastSeenAt: who.now,
          sourceType: source.type,
          source: source.label,
          sourceDetail: source.detail,
          country: countryOfZone(hit.timeZone),
          device: deviceOf(who.ua, !!hit.touch),
          browser: browserOf(who.ua),
          landingPage: page!,
          exitPage: page!,
          signedIn: !!hit.signedIn,
          setupStarted: setup,
          excluded,
        })
        .returning({ id: siteVisits.id });
      id = row.id;
    }
    await db.insert(sitePageViews).values({ visitId: id!, page: page!, createdAt: who.now });
  });
}

export const sourceKey = (v: { sourceType: string; source: string; sourceDetail: string | null }) => `${v.sourceType}|${v.source}|${v.sourceDetail ?? ""}`;

/** They got a string setup. Never throws: counting must not break the thing being counted. */
export async function noteSetupDone(who: Who): Promise<void> {
  try {
    await inTurn(who, async () => {
      const { visit } = await current(who);
      if (visit) await db.update(siteVisits).set({ setupDone: true, lastSeenAt: who.now }).where(eq(siteVisits.id, visit.id));
    });
  } catch (err) {
    console.error("[visits] setup not noted:", err);
  }
}

/** They made an account. The account learns its kind of source and the day, never which visit it was. */
export async function noteSignup(who: Who, userId: number): Promise<void> {
  try {
    await inTurn(who, async () => {
      const { key, visit } = await current(who);
      if (!visit || visit.excluded) return;
      await db.update(siteVisits).set({ signedUp: true, lastSeenAt: who.now }).where(eq(siteVisits.id, visit.id));
      const [{ done }] = await db.select({ done: sql<boolean>`bool_or(${siteVisits.setupDone})` }).from(siteVisits).where(eq(siteVisits.visitorKey, key));
      await db.update(users).set({ signupVisit: { day: dayOf(visit.startedAt), source: sourceKey(visit), setup: !!done } }).where(eq(users.id, userId));
    });
  } catch (err) {
    console.error("[visits] sign-up not noted:", err);
  }
}
