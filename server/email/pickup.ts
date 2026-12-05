import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "../db";
import { bookings, shops, users } from "@shared/schema";
import { mailer, recordEmailEvent, type MailSender } from "../email";
import { emailConfig } from "./config";
import { sendOnce } from "./ledger";
import { bookingEmail } from "./templates";

/**
 * "Your racket is still waiting at Baseline Stringing." One nudge to a player
 * whose racket has been ready for a few days and not collected. Shops spend a
 * lot of time chasing uncollected rackets; this does it for them.
 *
 * Transactional (it's about the player's own booking), sent once per booking
 * through the email ledger, so a retry or a second server can never double-send.
 * Walk-in customers without a 10IS account already got the "ready" email.
 */

export const PICKUP_AFTER_DAYS = 3;
export const PICKUP_MAX_DAYS = 10;
const DAY = 86_400_000;

/** When the job was marked ready (the last "ready" entry in its log). */
export function readySince(statusLog: Array<{ status: string; at: string }>): Date | null {
  const e = [...statusLog].reverse().find((x) => x.status === "ready");
  return e ? new Date(e.at) : null;
}

export async function runPickupReminders(opts: { send?: MailSender | null; now?: Date } = {}) {
  const send = opts.send === undefined ? mailer() : opts.send;
  const now = opts.now ?? new Date();
  const rows = await db
    .select({ booking: bookings, shop: shops, user: users })
    .from(bookings)
    .innerJoin(shops, eq(shops.id, bookings.shopId))
    .innerJoin(users, eq(users.id, bookings.playerUserId))
    .where(and(eq(bookings.status, "ready"), isNotNull(bookings.playerUserId)));

  let due = 0;
  let sent = 0;
  for (const { booking, shop, user } of rows) {
    const since = readySince(booking.statusLog);
    if (!since || now.getTime() - since.getTime() < PICKUP_AFTER_DAYS * DAY) continue;
    // Too old to be useful, and likely collected but never marked. Also keeps the first run after
    // this ships from emailing every long-stale "ready" booking at once.
    if (now.getTime() - since.getTime() > PICKUP_MAX_DAYS * DAY) continue;
    if (shop.isDemo || user.unsubscribedAt) continue;
    due++;
    if (!send) continue;
    const days = Math.floor((now.getTime() - since.getTime()) / DAY);
    const where = [shop.address, shop.city].filter(Boolean).join(", ");
    const rendered = bookingEmail(
      { firstName: user.firstName, appUrl: emailConfig.appUrl, postalAddress: emailConfig.postalAddress },
      {
        subject: `Your ${booking.racketLabel} is waiting at ${shop.name}`,
        eyebrow: "Ready for pickup",
        headline: "Your racket is still waiting.",
        lines: [
          `${shop.name} finished your ${booking.racketLabel} ${days} days ago and it's ready to collect${where ? ` at ${where}` : ""}.`,
          ...(shop.openingHours ? [`Opening hours: ${shop.openingHours}.`] : []),
          ...(shop.phone ? [`Can't make it? Call them on ${shop.phone}.`] : []),
        ],
        button: { href: `${emailConfig.appUrl}/bookings`, label: "See my booking" },
      },
    );
    const status = await sendOnce(
      send,
      { userId: user.id, kind: "booking", template: "pickup-reminder", dedupeKey: `pickup/${booking.id}`, now },
      // The account's current address (they may have changed it since booking).
      { to: user.email, subject: rendered.subject, text: rendered.text, html: rendered.html, tags: [{ name: "category", value: "booking" }] },
    );
    if (status === "sent") {
      sent++;
      await recordEmailEvent({ email: user.email, userId: user.id, kind: "sent", category: "transactional", source: "pickup-reminder", at: now });
    }
  }
  return { due, sent };
}
