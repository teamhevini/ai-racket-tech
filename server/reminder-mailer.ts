import { reminderIsDue, reminderState, describeDaysLeft } from "@shared/reminders";
import { emailConfig, scopedKey } from "./email/config";
import { reminderEmail, reminderSubject } from "./email/templates";
import { storage } from "./storage";
import { log } from "./log";
import { track } from "./ops/pulse";
import { runPickupReminders } from "./email/pickup";
import { listUnsubscribeHeaders, mailer, recordEmailEvent, resendMail, unsubscribeUrl, type MailMessage, type MailSender } from "./email";
export { escapeHtml } from "./email";

/**
 * Emails players whose strings are due. Runs on a timer in production and can be
 * triggered by a cron hitting POST /api/cron/reminders. Sends at most one email per
 * racket per string job (lastReminderSentAt resets whenever a new job is logged).
 *
 * Email is sent through Resend when RESEND_API_KEY is set. Without it the job
 * still runs and reports who *would* be emailed; in-app reminders and calendar
 * files work regardless.
 */

export type { MailMessage as ReminderEmail, MailSender as Sender } from "./email";
export const resendSender: MailSender = resendMail;

export async function runReminderJob(opts: { send?: MailSender; now?: Date } = {}) {
  const send = opts.send ?? mailer();
  const now = opts.now ?? new Date();
  const users = await storage.getUsersWithEmailReminders();
  let due = 0;
  let sent = 0;

  for (const user of users) {
    // Unsubscribed from everything via an email link: never email them again.
    if (user.unsubscribedAt) continue;
    const rackets = (await storage.getSavedRackets(user.id)).filter((r) => r.reminderEnabled);
    if (rackets.length === 0) continue;
    const latest = await storage.getLatestJobs(user.id, rackets.map((r) => r.id));
    const dueRackets = rackets
      .map((r) => {
        const job = latest.get(r.id);
        const state = reminderState(
          {
            hoursPerWeek: r.hoursPerWeek,
            restringIntervalDays: r.restringIntervalDays,
            mains: job?.mains,
            crosses: job?.crosses,
            lastStrungAt: job?.strungAt ?? null,
          },
          now,
        );
        return { racket: r, state, job };
      })
      .filter(({ racket, state, job }) => {
        if (!reminderIsDue(state)) return false;
        // Already reminded about this set of strings.
        return !(racket.lastReminderSentAt && job && racket.lastReminderSentAt > job.strungAt);
      });
    if (dueRackets.length === 0) continue;
    due += dueRackets.length;

    // In the player's own language (English when they haven't picked one). Never part of the idempotency key below.
    const subject = reminderSubject(dueRackets.map(({ racket }) => ({ name: racket.nickname })), user.locale);
    const rendered = reminderEmail(
      {
        firstName: user.firstName?.trim() || null,
        appUrl: emailConfig.appUrl,
        postalAddress: emailConfig.postalAddress,
        locale: user.locale,
        unsubscribe: { url: unsubscribeUrl(user.email, "reminders"), list: "reminders" },
        due: dueRackets.map(({ racket, state, job }) => ({
          id: racket.id,
          name: racket.nickname,
          detail: [racket.brand, racket.model].filter(Boolean).join(" ") || job?.mains || null,
          status: state.status,
          daysLeft: state.daysLeft,
          freshness: state.freshness,
          label: describeDaysLeft(state.daysLeft),
          remindersOn: true,
          strungAt: job?.strungAt ?? null,
        })),
      },
      subject,
    );
    const email: MailMessage = {
      to: user.email,
      subject,
      text: rendered.text,
      html: rendered.html,
      headers: listUnsubscribeHeaders(user.email),
      tags: [{ name: "category", value: "reminder" }],
      // One key per set of strings: a retry after a crash can't send the same reminder twice.
      idempotencyKey: scopedKey(`reminder/${user.id}/${dueRackets.map(({ racket, job }) => `${racket.id}-${job?.id ?? 0}`).join(".")}`),
    };

    if (!send) {
      log(`would email ${dueRackets.length} reminder(s) to user ${user.id} (RESEND_API_KEY not set)`, "reminders");
      continue;
    }
    try {
      await send(email);
      sent++;
      await recordEmailEvent({ email: user.email, userId: user.id, kind: "sent", category: "reminders", source: "reminder-job", at: now });
      for (const { racket } of dueRackets) {
        await storage.updateSavedRacket(racket.id, user.id, { lastReminderSentAt: now });
      }
    } catch (err) {
      console.error(`[reminders] failed for user ${user.id}:`, err);
    }
  }
  return { checkedUsers: users.length, dueRackets: due, emailsSent: sent };
}

export function startReminderSchedule() {
  const every = 6 * 60 * 60 * 1000;
  const tick = () => {
    track("reminders", () => runReminderJob()).catch((err) => console.error("[reminders] job failed:", err));
    // Rackets strung, ready, and still not collected after a few days: one nudge to the player.
    runPickupReminders().catch((err) => console.error("[pickup] job failed:", err));
  };
  setTimeout(tick, 60_000).unref();
  setInterval(tick, every).unref();
}
