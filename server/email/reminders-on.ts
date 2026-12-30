import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { emailEvents, emailSends, savedRackets, stringJobs, users, type User } from "@shared/schema";
import { log } from "../log";
import { listUnsubscribeHeaders, optOutState, recordEmailEvent, unsubscribeUrl } from "../email";
import { emailConfig, isDeliverable } from "./config";
import { people } from "./context";
import { ledgerFor, recentlyMailed, retryable, sendOnce } from "./ledger";
import { pause, type Sender } from "./send";
import { emailLocale } from "./strings";
import { remindersOnEmail } from "./templates";

/**
 * One email, once, to players who saved a racket before saving one asked for a restring date
 * and turned reminders on. It asks them to open their bag, where a card finishes the job.
 *
 * Nothing sends it on a schedule. An admin presses the button in Admin → Email after seeing the count.
 */

const KIND = "reminders-on";
const dedupeKey = (userId: number) => `${KIND}/${userId}`;

/** When saving a racket started asking for the date (#45). The email says "we never asked", so it's only true before this. */
export const ASKED_FROM = new Date("2026-12-28T16:00:00Z");
/** At most one marketing email per person per day. */
const SPACING = 20 * 3_600_000;

export interface NudgeOpts {
  now?: Date;
  deliverable?: (email: string) => boolean;
}

/**
 * What stops one person getting it, read fresh from the database. Also run right before each send,
 * because someone may have unsubscribed, or turned reminders on, since the count was made.
 */
async function racketToAskAbout(userId: number): Promise<{ user: User; racket: string } | null> {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  // lastRestrungAt is a date from the first version of 10IS. It becomes a logged restring when they open their bag.
  if (!user || !user.emailMarketing || user.unsubscribedAt || user.reminderEnabled || user.lastRestrungAt) return null;
  const [racket] = await db
    .select()
    .from(savedRackets)
    .where(and(eq(savedRackets.userId, userId), eq(savedRackets.reminderEnabled, true)))
    .orderBy(asc(savedRackets.createdAt), asc(savedRackets.id))
    .limit(1);
  if (!racket || !racket.createdAt || racket.createdAt >= ASKED_FROM) return null;
  const [job] = await db.select({ id: stringJobs.id }).from(stringJobs).where(eq(stringJobs.userId, userId)).limit(1);
  if (job) return null;
  // Turned reminder emails off, or unsubscribed: the bag won't show them the card either.
  const email = user.email.trim().toLowerCase();
  const events = await db
    .select({ id: emailEvents.id, email: emailEvents.email, kind: emailEvents.kind, category: emailEvents.category, at: emailEvents.createdAt })
    .from(emailEvents)
    .where(eq(emailEvents.email, email));
  const out = optOutState(events).get(email);
  if (out && (out.all || out.marketing || out.reminders)) return null;
  return { user, racket: racket.nickname };
}

/** Who would get it now, who has to wait until tomorrow, and how the ones already sent did. */
export async function nudgeStatus(opts: NudgeOpts = {}) {
  const now = opts.now ?? new Date();
  const deliverable = opts.deliverable ?? isDeliverable;
  const list = await db
    .select()
    .from(users)
    .where(and(eq(users.emailMarketing, true), isNull(users.unsubscribedAt), eq(users.reminderEnabled, false)));
  const players = (await people(list.filter((u) => deliverable(u.email)))).filter((p) => p.audience === "player");
  const ids = players.map((p) => p.user.id);
  const [ledger, mailed] = await Promise.all([ledgerFor(ids, [KIND]), recentlyMailed(ids, new Date(now.getTime() - SPACING))]);
  const done = new Set(ledger.filter((r) => !retryable(r, now)).map((r) => r.userId));
  const ready: number[] = [];
  let waiting = 0;
  for (const id of ids) {
    if (done.has(id) || !(await racketToAskAbout(id))) continue;
    if (mailed.has(id)) waiting++;
    else ready.push(id);
  }
  const sentTo = await db.select({ on: users.reminderEnabled, off: users.unsubscribedAt }).from(emailSends).innerJoin(users, eq(users.id, emailSends.userId)).where(and(eq(emailSends.kind, KIND), eq(emailSends.status, "sent")));
  return { ready, waiting, sent: sentTo.length, turnedOn: sentTo.filter((u) => u.on && !u.off).length };
}

/** Why it can't go out at all, or null. */
export function nudgeBlocked(): "paused" | "no-address" | null {
  if (process.env.EMAIL_PROGRAM_PAUSED === "1") return "paused";
  // US law (CAN-SPAM) needs a postal address in every marketing email.
  if (!emailConfig.postalAddress) return "no-address";
  return null;
}

/** Sends it to everyone who's ready. Without `send` it's a dry run: it only logs who would get it. */
export async function runRemindersOn(opts: NudgeOpts & { send?: Sender | null; pauseMs?: number } = {}) {
  const now = opts.now ?? new Date();
  const send = opts.send ?? null;
  const result = { sent: 0, failed: 0, skipped: 0, dryRun: !send };
  if (nudgeBlocked()) return result;
  const { ready } = await nudgeStatus(opts);
  for (const id of ready) {
    if (!send) {
      log(`would send ${KIND} to user ${id} (dry run)`, "email");
      continue;
    }
    const person = await racketToAskAbout(id);
    if (!person) {
      result.skipped++;
      continue;
    }
    const { user, racket } = person;
    const email = remindersOnEmail({
      firstName: user.firstName?.trim() || null,
      appUrl: emailConfig.appUrl,
      postalAddress: emailConfig.postalAddress,
      unsubscribe: { url: unsubscribeUrl(user.email, "marketing"), list: "marketing" },
      locale: emailLocale(user.locale),
      racket,
    });
    const status = await sendOnce(send, { userId: id, kind: KIND, template: KIND, dedupeKey: dedupeKey(id), now }, {
      to: user.email,
      subject: email.subject,
      html: email.html,
      text: email.text,
      headers: listUnsubscribeHeaders(user.email),
      tags: [{ name: "category", value: KIND }],
    });
    if (status === "sent") {
      result.sent++;
      await recordEmailEvent({ email: user.email, userId: id, kind: "sent", category: "marketing", source: KIND, at: now });
    } else if (status === "failed") result.failed++;
    else result.skipped++;
    await pause(opts.pauseMs ?? 0);
  }
  return result;
}
