import * as T from "./templates";
import { emailConfig } from "./config";
import { shopLink } from "./discount";
import type { RacketHealth } from "./context";

/** Sample data for every email, for the admin preview and the screenshot script. */
export function previewEmails(): Array<{ id: string; name: string; email: T.Rendered }> {
  const appUrl = emailConfig.appUrl;
  const unsub = (list: "marketing" | "reminders") => ({ url: `${appUrl}/unsubscribe?token=preview&c=${list}`, list });
  const base = { firstName: "Maria", appUrl, postalAddress: emailConfig.postalAddress };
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
      email: T.bookingEmail(base, {
        subject: "Your Match racket is waiting at Baseline Strings",
        eyebrow: "Ready for pickup",
        headline: "Your racket is still waiting.",
        lines: ["Baseline Strings finished your Match racket 3 days ago and it's ready to collect at 1 Court Rd, Portland.", "Can't make it? Call them on (503) 555-0100."],
        button: { href: `${appUrl}/bookings`, label: "See my booking" },
      }),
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
    {
      id: "reminder",
      name: "Restring reminder",
      email: T.reminderEmail({ ...base, unsubscribe: unsub("reminders"), due: rackets.slice(0, 1) }, "Time to restring Match racket"),
    },
  ];
}
