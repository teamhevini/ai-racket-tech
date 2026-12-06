import type { Router } from "express";
import { z } from "zod";
import { users } from "@shared/schema";
import { bucketsBetween, isoDay, nextBucket } from "@shared/admin-range";
import { asyncHandler } from "../auth";
import { db } from "../db";
import { storage } from "../storage";
import { recordActivity } from "../activity";
import { maskEmail, optOutState, recordEmailEvent, unsubscribeUrl } from "../email";
import { parseBody } from "../routes/util";
import { ACCOUNT_TYPE_LABEL, countIn, inRange, invalidateFacts, loadFacts, series, type Facts, type FactUser } from "./facts";
import { metric, rangeOf, rangePayload, toCsv } from "./http";

/**
 * Email: who can be mailed, what was sent, who opted out. Also the founder's mailing
 * list export (each row carries its own unsubscribe link) and a manual suppression for
 * people who reply "stop".
 */

const CATEGORY_LABEL: Record<string, string> = { marketing: "Tips & weekly", reminders: "Reminders", all: "Everything", transactional: "Account" };
const SOURCE_LABEL: Record<string, string> = {
  link: "Email link",
  "one-click": "One-click (mail app)",
  account: "Account settings",
  admin: "Added by admin",
  signup: "Signup",
};

/** Opt-out state per address from the event log (covers people without accounts). */
const optOuts = (f: Facts) => optOutState(f.emailEvents);

/** Opted in to product news, not unsubscribed, not suppressed. */
export function marketingAudience(f: Facts): FactUser[] {
  const out = optOuts(f);
  return f.customers.filter((u) => {
    const s = out.get(u.email.toLowerCase());
    return u.emailMarketing && !u.unsubscribedAt && !s?.all && !s?.marketing;
  });
}

function reminderAudience(f: Facts): FactUser[] {
  const out = optOuts(f);
  return f.customers.filter((u) => {
    const s = out.get(u.email.toLowerCase());
    return u.reminderEnabled && !u.unsubscribedAt && !s?.all && !s?.reminders;
  });
}

export function emailPayload(f: Facts, range: ReturnType<typeof rangeOf>) {
  const { from, to, prevFrom, prevTo, bucket } = range;
  const ev = f.emailEvents;
  const sends = ev.filter((e) => e.kind === "sent");
  const unsubs = ev.filter((e) => e.kind === "unsubscribe");
  const marketingIn = ev.filter((e) => (e.kind === "subscribe" || e.kind === "resubscribe") && (e.category === "marketing" || e.category === "all"));
  const marketingOut = ev.filter((e) => e.kind === "unsubscribe" && (e.category === "marketing" || e.category === "all"));
  const net = (a: Date, b: Date) => countIn(marketingIn, a, b) - countIn(marketingOut, a, b);

  const subscribers = marketingAudience(f);
  const reminderSubs = reminderAudience(f);
  const reachable = new Set([...subscribers, ...reminderSubs].map((u) => u.id)).size;
  const netNow = net(from, to);
  // Only members who clicked unsubscribe in an email 10IS sent count against 10IS's own sends.
  // Outreach-list opt-outs (no account, emails sent from another tool) and account-page
  // toggles would otherwise inflate it.
  const linkUnsubs = unsubs.filter((e) => e.userId && (e.source === "link" || e.source === "one-click"));
  const rate = (a: Date, b: Date) => {
    const s = countIn(sends, a, b);
    return s ? Math.round((countIn(linkUnsubs, a, b) / s) * 1000) / 10 : 0;
  };

  const cards = [
    metric({
      key: "subscribers",
      label: "Subscribers",
      value: subscribers.length,
      // Point-in-time count rewound by the opt-ins and opt-outs logged in the range.
      prev: Math.max(0, subscribers.length - netNow),
      format: "int",
      hint: "Opted in to product news and not unsubscribed",
    }),
    metric({ key: "reminderSubscribers", label: "Reminder subscribers", value: reminderSubs.length, prev: null, format: "int", hint: "Restring reminder emails switched on" }),
    metric({ key: "unsubscribes", label: "Unsubscribes", value: countIn(unsubs, from, to), prev: countIn(unsubs, prevFrom, prevTo), format: "int", spark: series(unsubs, (x) => x.at, from, to, bucket) }),
    metric({ key: "unsubRate", label: "Unsub rate", value: rate(from, to), prev: rate(prevFrom, prevTo), format: "pct", hint: "Members who used an unsubscribe link ÷ emails 10IS sent" }),
    metric({ key: "sends", label: "Emails sent", value: countIn(sends, from, to), prev: countIn(sends, prevFrom, prevTo), format: "int", spark: series(sends, (x) => x.at, from, to, bucket) }),
    metric({ key: "net", label: "Net subscribers", value: netNow, prev: net(prevFrom, prevTo), format: "int", hint: "Product-news opt-ins minus opt-outs" }),
  ];

  const tally = (rows: typeof ev, key: "category" | "source", a: Date, b: Date) => {
    const m = new Map<string, number>();
    for (const e of rows) if (inRange(e.at, a, b)) m.set(e[key] ?? "unknown", (m.get(e[key] ?? "unknown") ?? 0) + 1);
    return m;
  };
  const list = (cur: Map<string, number>, prev: Map<string, number>, labels: Record<string, string>) =>
    [...new Set([...cur.keys(), ...prev.keys()])]
      .map((k) => ({ key: k, label: labels[k] ?? k, value: cur.get(k) ?? 0, prev: prev.get(k) ?? 0 }))
      .sort((a, b) => b.value - a.value || b.prev - a.prev);

  const recent = unsubs
    .filter((e) => inRange(e.at, from, to))
    .sort((a, b) => b.at.getTime() - a.at.getTime() || b.id - a.id)
    .slice(0, 25)
    .map((e) => {
      const u = e.userId ? f.userById.get(e.userId) : undefined;
      return {
        id: e.id,
        at: e.at.toISOString(),
        category: e.category,
        source: e.source,
        userId: u ? u.id : null,
        name: u ? u.name : null,
        email: u ? null : maskEmail(e.email),
      };
    });

  return {
    range: rangePayload(range),
    reachable,
    cards,
    unsubscribesByCategory: list(tally(unsubs, "category", from, to), tally(unsubs, "category", prevFrom, prevTo), CATEGORY_LABEL),
    unsubscribesBySource: list(tally(unsubs, "source", from, to), tally(unsubs, "source", prevFrom, prevTo), SOURCE_LABEL),
    sendsByCategory: list(tally(sends, "category", from, to), tally(sends, "category", prevFrom, prevTo), CATEGORY_LABEL),
    series: bucketsBetween(from, to, bucket).map((b) => {
      const e = nextBucket(b, bucket);
      return { t: isoDay(b), sends: countIn(sends, b, e), unsubscribes: countIn(unsubs, b, e) };
    }),
    recent,
  };
}

export function registerEmail(r: Router) {
  r.get(
    "/api/admin/cc/email",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      res.json(emailPayload(f, rangeOf(req, f)));
    }),
  );

  r.get(
    "/api/admin/cc/email/subscribers.csv",
    asyncHandler(async (_req, res) => {
      const f = await loadFacts({ fresh: true });
      const audience = marketingAudience(f);
      const first = new Map((await db.select({ id: users.id, firstName: users.firstName }).from(users)).map((x) => [x.id, x.firstName]));
      const rows: unknown[][] = [["email", "first_name", "account_type", "city", "state", "signup_date", "unsubscribe_url"]];
      for (const u of audience.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
        rows.push([u.email, first.get(u.id) ?? "", ACCOUNT_TYPE_LABEL[u.accountType], u.homeCity ?? "", u.homeState ?? "", isoDay(u.createdAt), unsubscribeUrl(u.email, "marketing")]);
      }
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="10is-mailing-list-${isoDay(new Date())}.csv"`);
      res.send(toCsv(rows));
    }),
  );

  r.post(
    "/api/admin/cc/email/suppress",
    asyncHandler(async (req, res) => {
      const data = parseBody(z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address").max(160) }), req.body, res);
      if (!data) return;
      const user = await storage.getUserByEmail(data.email);
      if (user) await storage.updateUser(user.id, { unsubscribedAt: new Date(), emailMarketing: false, reminderEnabled: false });
      await recordEmailEvent({ email: data.email, userId: user?.id ?? null, kind: "unsubscribe", category: "all", source: "admin" });
      await recordActivity(user?.id ?? null, "unsubscribe", { meta: { category: "all", source: "admin" } });
      invalidateFacts();
      res.json({ success: true, email: maskEmail(data.email), hasAccount: !!user });
    }),
  );
}
