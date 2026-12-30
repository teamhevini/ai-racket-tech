import * as T from "./templates";
import { emailConfig } from "./config";
import { shopLink } from "./discount";
import type { RacketHealth } from "./context";

/** Sample data for every email, for the admin preview and the screenshot script. */
export function previewEmails(locale?: string): Array<{ id: string; name: string; email: T.Rendered }> {
  const appUrl = emailConfig.appUrl;
  const unsub = (list: "marketing" | "reminders") => ({ url: `${appUrl}/unsubscribe?token=preview&c=${list}`, list });
  const base = { firstName: "Maria", appUrl, postalAddress: emailConfig.postalAddress, locale };
  const code = { code: "10IS-K7M4QX", href: shopLink("10IS-K7M4QX", "10is-welcome") };
  const member = { code: "10IS-MEMBER-P3RT9W", href: shopLink("10IS-MEMBER-P3RT9W", "10is-member") };
  const welcome = { ...base, unsubscribe: unsub("marketing"), joined: "2 December", code, member: null, heviniOpen: true };
  const memberWelcome = { ...welcome, code: null, member };
  const shop = { name: "Baseline Strings", slug: "baseline-strings" };
  const fresh = { racketCount: 0, hasJob: false, remindersOn: false, hasStringer: false, bookings: 0 };
  const halfway = { racketCount: 1, hasJob: false, remindersOn: true, hasStringer: false, bookings: 0 };
  const rackets: RacketHealth[] = [
    { id: 1, name: "Match racket", detail: "Babolat Pure Aero · RPM Blast 17", status: "overdue", daysLeft: -4, freshness: 0, label: "4 days overdue", remindersOn: true, strungAt: null },
    { id: 2, name: "Backup", detail: "Babolat Pure Aero · Hyper-G / X-One", status: "due-soon", daysLeft: 6, freshness: 0.21, label: "Due in 6 days", remindersOn: true, strungAt: null },
    { id: 3, name: "Doubles stick", detail: "Wilson Blade 98 · NXT 16", status: "fresh", daysLeft: 38, freshness: 0.68, label: "68% left", remindersOn: true, strungAt: null },
  ];
  const booking = { racketLabel: "Match racket", shopName: "Baseline Strings" };
  const weekly = { tag: "Weekly · Thu 3 Dec", weekKey: "2026-12-03" };
  return [
    { id: "player-welcome", name: "Player welcome (day 0)", email: T.playerWelcome(welcome) },
    { id: "player-add-racket", name: "Player: add your racket (day 2)", email: T.playerAddRacket(welcome) },
    { id: "player-reminders", name: "Player: set up reminders (day 5)", email: T.playerReminders({ ...welcome, facts: halfway }) },
    { id: "player-stringer", name: "Player: book your stringer (day 11)", email: T.playerStringer({ ...welcome, facts: fresh }) },
    { id: "player-welcome-member", name: "Player welcome, already a Pro member (day 0)", email: T.playerWelcome(memberWelcome) },
    { id: "player-welcome-before-opening", name: "Player welcome, before hevini.com opens (day 0)", email: T.playerWelcome({ ...welcome, code: null, heviniOpen: false, codeComing: true }) },
    { id: "stringer-welcome", name: "Stringer welcome (day 0)", email: T.stringerWelcome({ ...welcome, shop }) },
    { id: "stringer-share-link", name: "Stringer: share your booking link (day 2)", email: T.stringerShareLink({ ...welcome, shop }) },
    { id: "stringer-walk-ins", name: "Stringer: walk-ins (day 5)", email: T.stringerWalkIns({ ...welcome, shop }) },
    {
      id: "pickup-reminder",
      name: "Player: racket ready but not collected (day 3)",
      email: T.pickupReminderEmail(base, {
        racketLabel: "Match racket",
        shopName: "Baseline Strings",
        days: 3,
        where: "1 Court Rd, Portland",
        openingHours: "Mon to Fri, 9 to 6",
        phone: "(503) 555-0100",
      }),
    },
    { id: "booking-accepted", name: "Player: booking confirmed", email: T.bookingUpdateEmail(base, { ...booking, status: "accepted", walkIn: false }) },
    { id: "booking-ready", name: "Player: ready for pickup", email: T.bookingUpdateEmail(base, { ...booking, status: "ready", walkIn: false }) },
    { id: "booking-declined", name: "Player: booking declined", email: T.bookingUpdateEmail(base, { ...booking, status: "declined", walkIn: false }) },
    { id: "walk-in-ready", name: "Walk-in customer: ready for pickup", email: T.bookingUpdateEmail(base, { ...booking, status: "ready", walkIn: true, claimCode: "preview" }) },
    { id: "password-reset", name: "Password reset", email: { preheader: "", ...T.passwordResetEmail({ firstName: base.firstName, link: `${appUrl}/reset-password?token=preview`, hasPassword: true, locale }) } },
    {
      id: "contact-request",
      name: "To us: someone used the contact form",
      email: { preheader: "", ...T.contactRequestEmail({ subject: "Contact form: Book a call (Tennis club)", lines: ["Business: Tennis club", "Wants to: Book a call", "Size: 1 to 3 courts", "Reply to: maria@example.com", "", "We string about 20 rackets a week."] }) },
    },
    { id: "stringer-joined", name: "Player: the stringer you invited joined", email: T.stringerJoined({ ...base, shop: { ...shop, city: "Portland" } }) },
    { id: "stringer-own-bag", name: "Stringer: your own bag (day 11)", email: T.stringerOwnBag({ ...welcome, shop, facts: fresh }) },
    {
      id: "player-weekly",
      name: "Weekly: player",
      email: T.playerWeekly({ ...base, unsubscribe: unsub("marketing"), ...weekly, rackets, due: rackets.slice(0, 2), stringer: { name: "Baseline Strings", slug: "baseline-strings" }, member: null, heviniOpen: true }),
    },
    {
      id: "player-weekly-member",
      name: "Weekly: Pro member",
      email: T.playerWeekly({ ...base, unsubscribe: unsub("marketing"), ...weekly, rackets, due: rackets.slice(0, 2), stringer: { name: "Baseline Strings", slug: "baseline-strings" }, member, heviniOpen: true }),
    },
    {
      id: "member-code",
      name: "Member code is live (after upgrading)",
      email: T.memberCodeEmail({ ...base, plan: "Pro", member, renewal: false }),
    },
    {
      id: "welcome-code",
      name: "Opening day: your $10 code (joined before the shop opened)",
      email: T.welcomeCodeEmail({ ...base, unsubscribe: unsub("marketing"), code }),
    },
    {
      id: "stringer-weekly",
      name: "Weekly: stringer",
      email: T.stringerWeekly({
        ...base,
        firstName: "Sam",
        unsubscribe: unsub("marketing"),
        ...weekly,
        shop: { ...shop, plan: "pro" },
        week: { newBookings: 9, finished: 7, revenueCents: 24500, waiting: 2, inQueue: 5, customersDue: 4, walkIns: 12, allTimeBookings: 61 },
        own: { rackets: rackets.slice(1, 2), due: rackets.slice(1, 2) },
        member: null,
        heviniOpen: true,
      }),
    },
    { id: "reminders-on", name: "Player: reminders are off (sent once, from Admin)", email: T.remindersOnEmail({ ...base, unsubscribe: unsub("marketing"), racket: "Pure Aero" }) },
    {
      id: "reminder",
      name: "Restring reminder",
      email: T.reminderEmail({ ...base, unsubscribe: unsub("reminders"), due: rackets.slice(0, 1) }, "Time to restring Match racket"),
    },
  ];
}
