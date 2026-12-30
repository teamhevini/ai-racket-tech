import { and, eq, gte, inArray, isNull, lt, max, sql } from "drizzle-orm";
import { db } from "../db";
import { emailSends, users } from "@shared/schema";
import { isDeliverable } from "../email/config";
import { people } from "../email/context";
import { MAX_ATTEMPTS } from "../email/ledger";
import { nudgeBlocked, nudgeStatus } from "../email/reminders-on";
import { mailer } from "../email";
import { countIn, customerRackets, loadFacts, mrrAt, payingSubjects } from "../admin/facts";
import { emailCheckOn, lastEmailSentAt } from "./email-check";
import { pulse } from "./pulse";

/**
 * What the Watchman and Analyst agents may know: times, counts and yes/no. Never a name, an email
 * address, an id, a city, an error message or anything a person typed. tests/ops.test.ts checks this.
 */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const latest = (a: Date | null, b: Date | null) => (a && b ? (new Date(a) > b ? new Date(a) : b) : a ? new Date(a) : b);
const iso = (d: Date | null) => d?.toISOString() ?? null;

export async function opsStatus(now = new Date()) {
  const f = await loadFacts({ fresh: true });
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const n = sql<number>`count(*)::int`;
  const [[failed], [lastFail], [gaveUp], [stuck], [weekly], lastSentAt, nudge, unwelcomed] = await Promise.all([
    db.select({ n }).from(emailSends).where(and(eq(emailSends.status, "failed"), gte(emailSends.updatedAt, ago(DAY)))),
    db.select({ at: max(emailSends.updatedAt) }).from(emailSends).where(eq(emailSends.status, "failed")),
    db.select({ n }).from(emailSends).where(and(eq(emailSends.status, "failed"), gte(emailSends.attempts, MAX_ATTEMPTS), gte(emailSends.updatedAt, ago(7 * DAY)))),
    db.select({ n }).from(emailSends).where(and(eq(emailSends.status, "sending"), lt(emailSends.updatedAt, ago(HOUR)), gte(emailSends.updatedAt, ago(7 * DAY)))),
    db.select({ n }).from(emailSends).where(and(eq(emailSends.kind, "weekly"), eq(emailSends.status, "sent"), gte(emailSends.sentAt, ago(8 * DAY)))),
    lastEmailSentAt(),
    nudgeStatus({ now }),
    withoutWelcome(ago(3 * DAY), ago(HOUR)),
  ]);

  const real = f.runs.filter((r) => !r.userId || !f.adminIds.has(r.userId));
  const rackets = customerRackets(f);
  const jobs = f.jobs.filter((j) => !f.adminIds.has(j.userId));
  const booked = f.bookings.filter((b) => b.source !== "walk-in");
  const signups = f.customers.map((u) => ({ at: u.createdAt }));
  const left = f.customers.filter((u) => u.unsubscribedAt).map((u) => ({ at: u.unsubscribedAt! }));
  const count = (from: Date, to: Date) => ({
    signups: countIn(signups, from, to),
    setups: countIn(real, from, to),
    rackets: countIn(rackets, from, to),
    restrings: countIn(jobs, from, to),
    bookings: countIn(booked, from, to),
    unsubscribes: countIn(left, from, to),
  });
  // Rolling windows ending now, newest first: a report never compares a half-finished day with a full one.
  const windows = (size: number, many: number) => Array.from({ length: many }, (_, i) => count(ago((i + 1) * size), ago(i * size)));

  const byId = f.userById;
  const withRacket = new Set(rackets.map((r) => r.userId));
  const activated = new Set(rackets.filter((r) => r.reminderEnabled && byId.get(r.userId)?.reminderEnabled && !byId.get(r.userId)?.unsubscribedAt).map((r) => r.userId));
  return {
    at: now.toISOString(),
    server: {
      startedAt: iso(pulse.startedAt),
      production: process.env.NODE_ENV === "production",
      emailsRanAt: iso(pulse.jobs.emails.lastRunAt),
      emailsFinishedAt: iso(pulse.jobs.emails.lastOkAt),
      remindersRanAt: iso(pulse.jobs.reminders.lastRunAt),
      remindersFinishedAt: iso(pulse.jobs.reminders.lastOkAt),
    },
    ready: {
      email: !!mailer(),
      marketing: !nudgeBlocked(),
      dailyEmailCheck: emailCheckOn(),
      ai: !!(process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY),
      payments: !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET),
    },
    email: {
      lastSentAt: iso(lastSentAt),
      // The ledger remembers across deploys; the pulse also sees emails that skip the ledger (reminders, password resets).
      lastFailedAt: iso(latest(lastFail?.at ?? null, pulse.mail.lastFailAt)),
      failedInARow: pulse.mail.failedInARow,
      failedLastDay: failed.n,
      gaveUpLastWeek: gaveUp.n,
      stuckLastWeek: stuck.n,
      newPlayersWithoutWelcome: unwelcomed,
      weeklySentLast8Days: weekly.n,
    },
    totals: {
      accounts: f.customers.length,
      optedIn: f.customers.filter((u) => u.emailMarketing && !u.unsubscribedAt).length,
      withRacket: withRacket.size,
      remindersOn: activated.size,
      shops: f.shops.filter((s) => !s.demo).length,
      paying: payingSubjects(f, now),
      mrrCents: mrrAt(f, now),
    },
    remindersEmail: { sent: nudge.sent, turnedOn: nudge.turnedOn },
    days: windows(DAY, 15),
    weeks: windows(7 * DAY, 6),
  };
}

/** Opted-in people who joined in this window and have no welcome email recorded at all. */
async function withoutWelcome(from: Date, to: Date) {
  const rows = await db
    .select({ user: users })
    .from(users)
    .leftJoin(emailSends, and(eq(emailSends.userId, users.id), inArray(emailSends.kind, ["welcome"])))
    .where(and(eq(users.emailMarketing, true), eq(users.isAdmin, false), isNull(users.unsubscribedAt), isNull(emailSends.id), gte(users.createdAt, from), lt(users.createdAt, to)));
  const list = (await people(rows.map((r) => r.user))).filter((p) => p.audience !== "none" && isDeliverable(p.user.email));
  return list.length;
}
