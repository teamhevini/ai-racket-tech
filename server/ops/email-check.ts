import { and, eq, max } from "drizzle-orm";
import { db } from "../db";
import { emailEvents, emailSends, users } from "@shared/schema";
import { ADMIN_EMAIL } from "../auth";
import { mailer } from "../email";
import { sendOnce } from "../email/ledger";
import { emailConfig } from "../email/config";
import type { Sender } from "../email/send";

/**
 * Proves email works on days when no player was due one. In December every email failed for six
 * days, and a quiet day looked the same as a broken one.
 *
 * Goes to our own admin address and nobody else, at most once a day, and only when nothing has been
 * sent for 20 hours. Off unless OPS_EMAIL_CHECK=1.
 */
const QUIET = 20 * 3_600_000;
export const emailCheckOn = () => process.env.OPS_EMAIL_CHECK === "1";

/** The last time any email is known to have gone out: the ledger, or the log that reminders and bookings use. */
export async function lastEmailSentAt(): Promise<Date | null> {
  const [[a], [b]] = await Promise.all([
    db.select({ at: max(emailSends.sentAt) }).from(emailSends).where(eq(emailSends.status, "sent")),
    db.select({ at: max(emailEvents.createdAt) }).from(emailEvents).where(eq(emailEvents.kind, "sent")),
  ]);
  const times = [a?.at, b?.at].filter((t): t is Date => !!t).map((t) => new Date(t).getTime());
  return times.length ? new Date(Math.max(...times)) : null;
}

export async function runEmailCheck(opts: { now?: Date; send?: Sender | null } = {}): Promise<"off" | "too-early" | "not-needed" | "no-admin" | "sent" | "failed" | "taken"> {
  const now = opts.now ?? new Date();
  const send = opts.send === undefined ? mailer() : opts.send;
  if (!emailCheckOn() || !send) return "off";
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: emailConfig.timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const part = (type: string) => local.find((p) => p.type === type)!.value;
  // From 5am, so the morning report always has a fresh answer and nobody's phone buzzes at midnight.
  if (Number(part("hour")) < 5) return "too-early";
  const last = await lastEmailSentAt();
  if (last && now.getTime() - last.getTime() < QUIET) return "not-needed";
  const [admin] = await db.select({ id: users.id, email: users.email }).from(users).where(and(eq(users.email, ADMIN_EMAIL), eq(users.isAdmin, true)));
  if (!admin) return "no-admin";
  const day = `${part("year")}-${part("month")}-${part("day")}`;
  const text = "10IS sent this to itself because no other email went out in the last 20 hours. If you can read it, email works. Nothing to do.";
  return sendOnce(send, { userId: admin.id, kind: "ops-check", template: "ops-check", dedupeKey: `ops-check/${day}`, now }, {
    to: admin.email,
    subject: `10IS email check, ${day}`,
    text,
    html: `<p>${text}</p>`,
    tags: [{ name: "category", value: "ops-check" }],
  });
}
