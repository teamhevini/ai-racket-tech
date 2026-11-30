import type { Router } from "express";
import { bucketsBetween, isoDay, nextBucket, startOfUtcDay } from "@shared/admin-range";
import { asyncHandler } from "../auth";
import { activityTimes, countIn, DAY_MS, inRange, loadFacts, series, type Facts, type FactBooking } from "./facts";
import { metric, rangeOf, rangePayload } from "./http";

/**
 * Engagement: how often people come back (DAU/WAU/MAU), and what they do when they're
 * here — AI setups, bookings, rackets, reminders and stringer searches.
 */

const FUNNEL = ["requested", "accepted", "in_progress", "ready", "collected"] as const;
const FUNNEL_LABEL: Record<(typeof FUNNEL)[number], string> = {
  requested: "Requested",
  accepted: "Accepted",
  in_progress: "Stringing",
  ready: "Ready",
  collected: "Collected",
};
const SOURCES = ["app", "reminder", "sample", "profile", "walk-in"] as const;
const SOURCE_LABEL: Record<string, string> = { app: "App", reminder: "Reminder", sample: "Sample", profile: "Shop profile", "walk-in": "Walk-in" };
const CONFIDENCE_LABEL: Record<string, string> = { high: "High", medium: "Medium", estimated: "Estimated" };

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (a: number, b: number) => (b ? round1((a / b) * 100) : 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Distinct active customers per UTC day, built once per request. */
function dailyActive(f: Facts) {
  const days = new Map<number, Set<number>>();
  for (const t of activityTimes(f)) {
    const k = startOfUtcDay(t.at).getTime();
    let s = days.get(k);
    if (!s) days.set(k, (s = new Set()));
    s.add(t.userId);
  }
  const distinct = (from: Date, to: Date) => {
    const out = new Set<number>();
    for (let k = startOfUtcDay(from).getTime(); k < to.getTime(); k += DAY_MS) for (const u of days.get(k) ?? []) out.add(u);
    return out.size;
  };
  /** Average distinct actives per day over [from, to), not counting days still to come. */
  const avgDaily = (from: Date, to: Date) => {
    const end = Math.min(to.getTime(), startOfUtcDay(new Date()).getTime() + DAY_MS);
    let n = 0;
    let sum = 0;
    for (let k = startOfUtcDay(from).getTime(); k < end; k += DAY_MS) {
      sum += days.get(k)?.size ?? 0;
      n++;
    }
    return n ? round1(sum / n) : 0;
  };
  return { distinct, avgDaily };
}

/** The window's effective end: never later than tomorrow 00:00 UTC. */
const endOf = (to: Date) => new Date(Math.min(to.getTime(), startOfUtcDay(new Date()).getTime() + DAY_MS));

export function engagementPayload(f: Facts, range: ReturnType<typeof rangeOf>) {
  const { from, to, prevFrom, prevTo, bucket } = range;
  const buckets = bucketsBetween(from, to, bucket);
  const da = dailyActive(f);

  // ─── Stickiness ───────────────────────────────────────────────────────────
  const stick = (a: Date, b: Date) => {
    const end = endOf(b);
    const dau = da.avgDaily(a, b);
    const wau = da.distinct(new Date(end.getTime() - 7 * DAY_MS), end);
    const mau = da.distinct(new Date(end.getTime() - 30 * DAY_MS), end);
    return { dau, wau, mau, ratio: mau ? round1((dau / mau) * 100) : 0 };
  };
  const cur = stick(from, to);
  const prev = stick(prevFrom, prevTo);
  const stickSeries = buckets.map((b) => ({ t: isoDay(b), ...stick(b, nextBucket(b, bucket)) }));
  const spark = (k: "dau" | "wau" | "mau" | "ratio") => stickSeries.map((p) => ({ t: p.t, v: p[k] }));
  const stickiness = {
    cards: [
      metric({ key: "dau", label: "DAU", value: cur.dau, prev: prev.dau, format: "int", spark: spark("dau"), hint: "Average distinct active accounts per day" }),
      metric({ key: "wau", label: "WAU", value: cur.wau, prev: prev.wau, format: "int", spark: spark("wau"), hint: "Distinct active accounts in the last 7 days of the range" }),
      metric({ key: "mau", label: "MAU", value: cur.mau, prev: prev.mau, format: "int", spark: spark("mau"), hint: "Distinct active accounts in the last 30 days of the range" }),
      metric({ key: "stickiness", label: "Stickiness", value: cur.ratio, prev: prev.ratio, format: "pct", spark: spark("ratio"), hint: "DAU ÷ MAU" }),
    ],
    series: stickSeries,
  };

  // ─── AI setups ────────────────────────────────────────────────────────────
  const runs = f.runs.filter((x) => !x.userId || !f.adminIds.has(x.userId));
  const signedRuns = runs.filter((x) => x.userId);
  const anonRuns = runs.filter((x) => !x.userId);
  const runsIn = (a: Date, b: Date) => countIn(runs, a, b);
  const perActive = (a: Date, b: Date) => {
    const n = da.distinct(a, b);
    return n ? Math.round((countIn(signedRuns, a, b) / n) * 100) / 100 : 0;
  };
  const confidence = new Map<string, number>();
  for (const x of runs) if (inRange(x.at, from, to)) confidence.set(x.confidence, (confidence.get(x.confidence) ?? 0) + 1);
  const recommendations = {
    cards: [
      metric({ key: "runs", label: "AI setups", value: runsIn(from, to), prev: runsIn(prevFrom, prevTo), format: "int", spark: series(runs, (x) => x.at, from, to, bucket) }),
      metric({ key: "signedIn", label: "Signed in", value: countIn(signedRuns, from, to), prev: countIn(signedRuns, prevFrom, prevTo), format: "int", spark: series(signedRuns, (x) => x.at, from, to, bucket) }),
      metric({ key: "anonymous", label: "Anonymous", value: countIn(anonRuns, from, to), prev: countIn(anonRuns, prevFrom, prevTo), format: "int", spark: series(anonRuns, (x) => x.at, from, to, bucket), hint: "Run before signing in (claimed on signup)" }),
      metric({ key: "perActive", label: "Per active account", value: perActive(from, to), prev: perActive(prevFrom, prevTo), format: "ratio", hint: "Signed-in AI setups ÷ distinct active accounts" }),
    ],
    trend: { current: series(runs, (x) => x.at, from, to, bucket), previous: series(runs, (x) => x.at, prevFrom, prevTo, bucket) },
    confidence: ["high", "medium", "estimated", ...[...confidence.keys()].filter((k) => !CONFIDENCE_LABEL[k])].map((k) => ({
      key: k,
      label: CONFIDENCE_LABEL[k] ?? k,
      value: confidence.get(k) ?? 0,
    })),
  };

  // ─── Bookings ─────────────────────────────────────────────────────────────
  const app = f.bookings.filter((b) => b.source !== "walk-in");
  const walk = f.bookings.filter((b) => b.source === "walk-in");
  const appIn = (a: Date, b: Date) => app.filter((x) => inRange(x.at, a, b));
  const rank = (s: FactBooking["status"]) => FUNNEL.indexOf(s as (typeof FUNNEL)[number]);
  const fill = (xs: FactBooking[]) => pct(xs.filter((x) => rank(x.status) >= 1).length, xs.length);
  const cancel = (xs: FactBooking[]) => pct(xs.filter((x) => x.status === "cancelled").length, xs.length);
  const collectedIn = (a: Date, b: Date) => f.bookings.filter((x) => x.status === "collected" && inRange(x.collectedAt ?? x.at, a, b));
  const gmv = (a: Date, b: Date) => collectedIn(a, b).reduce((s, x) => s + (x.priceCents ?? 0), 0);
  const avgTicket = (a: Date, b: Date) => {
    const priced = collectedIn(a, b).filter((x) => x.priceCents != null);
    return priced.length ? Math.round(priced.reduce((s, x) => s + x.priceCents!, 0) / priced.length) : 0;
  };
  const turnaround = (a: Date, b: Date) =>
    round1(median(collectedIn(a, b).filter((x) => x.collectedAt && x.source !== "walk-in").map((x) => (x.collectedAt!.getTime() - x.at.getTime()) / DAY_MS)));
  const curApp = appIn(from, to);
  const prevApp = appIn(prevFrom, prevTo);
  const collected = f.bookings.filter((x) => x.status === "collected");
  const bookingsOut = {
    cards: [
      metric({ key: "app", label: "App bookings", value: curApp.length, prev: prevApp.length, format: "int", spark: series(app, (x) => x.at, from, to, bucket) }),
      metric({ key: "walkins", label: "Walk-ins", value: countIn(walk, from, to), prev: countIn(walk, prevFrom, prevTo), format: "int", spark: series(walk, (x) => x.at, from, to, bucket), hint: "Logged by stringers themselves" }),
      metric({ key: "fill", label: "Fill rate", value: fill(curApp), prev: fill(prevApp), format: "pct", hint: "App bookings a stringer accepted" }),
      metric({ key: "cancel", label: "Cancel rate", value: cancel(curApp), prev: cancel(prevApp), format: "pct", hint: "App bookings cancelled" }),
      metric({ key: "gmv", label: "GMV", value: gmv(from, to), prev: gmv(prevFrom, prevTo), format: "cents", spark: series(collected, (x) => x.collectedAt ?? x.at, from, to, bucket, (x) => x.priceCents ?? 0), hint: "Price of collected restrings (app and walk-in)" }),
      metric({ key: "ticket", label: "Avg ticket", value: avgTicket(from, to), prev: avgTicket(prevFrom, prevTo), format: "cents" }),
      metric({ key: "turnaround", label: "Median turnaround", value: turnaround(from, to), prev: turnaround(prevFrom, prevTo), format: "days", hint: "App booking requested → collected" }),
    ],
    funnel: FUNNEL.map((s, i) => ({ key: s === "in_progress" ? "stringing" : s, label: FUNNEL_LABEL[s], value: i === 0 ? curApp.length : curApp.filter((x) => rank(x.status) >= i).length })),
    exits: [
      { key: "cancelled", label: "Cancelled", value: curApp.filter((x) => x.status === "cancelled").length },
      { key: "declined", label: "Declined", value: curApp.filter((x) => x.status === "declined").length },
    ],
    sources: [...SOURCES, ...new Set(f.bookings.map((b) => b.source).filter((s) => !(SOURCES as readonly string[]).includes(s)))].map((s) => ({
      key: s,
      label: SOURCE_LABEL[s] ?? s,
      value: f.bookings.filter((b) => b.source === s && inRange(b.at, from, to)).length,
    })),
    series: buckets.map((b) => {
      const e = nextBucket(b, bucket);
      return { t: isoDay(b), app: countIn(app, b, e), walkins: countIn(walk, b, e), collected: collectedIn(b, e).length };
    }),
  };

  // ─── Saved rackets ────────────────────────────────────────────────────────
  const custIds = new Set(f.customers.map((u) => u.id));
  const rackets = f.rackets.filter((r) => custIds.has(r.userId));
  const racketTotals = (at: Date) => {
    const upto = rackets.filter((r) => r.at < at);
    const people = f.customers.filter((u) => u.createdAt < at).length;
    const owners = new Set(upto.map((r) => r.userId)).size;
    return { total: upto.length, avg: people ? Math.round((upto.length / people) * 100) / 100 : 0, share: pct(owners, people) };
  };
  const rNow = racketTotals(endOf(to));
  const rPrev = racketTotals(prevTo);
  const racketsOut = {
    cards: [
      metric({ key: "new", label: "Rackets saved", value: countIn(rackets, from, to), prev: countIn(rackets, prevFrom, prevTo), format: "int", spark: series(rackets, (x) => x.at, from, to, bucket) }),
      metric({ key: "total", label: "Rackets in bags", value: rNow.total, prev: rPrev.total, format: "int" }),
      metric({ key: "avg", label: "Per account", value: rNow.avg, prev: rPrev.avg, format: "ratio", hint: "Saved rackets ÷ accounts" }),
      metric({ key: "share", label: "With a racket", value: rNow.share, prev: rPrev.share, format: "pct", hint: "Accounts with at least one saved racket" }),
    ],
  };

  // ─── Restring reminders ───────────────────────────────────────────────────
  const reminderUsers = new Set(f.customers.filter((u) => u.reminderEnabled && !u.unsubscribedAt).map((u) => u.id));
  const reminderSends = f.emailEvents.filter((e) => e.kind === "sent" && e.category === "reminders");
  const jobs = f.jobs.filter((j) => custIds.has(j.userId));
  const jobsFromBookings = jobs.filter((j) => j.bookingId != null);
  const reminders = {
    racketsOn: rackets.filter((r) => r.reminderEnabled && reminderUsers.has(r.userId)).length,
    playersOn: reminderUsers.size,
    cards: [
      metric({ key: "sent", label: "Reminder emails", value: countIn(reminderSends, from, to), prev: countIn(reminderSends, prevFrom, prevTo), format: "int", spark: series(reminderSends, (x) => x.at, from, to, bucket) }),
      metric({ key: "jobs", label: "String jobs logged", value: countIn(jobs, from, to), prev: countIn(jobs, prevFrom, prevTo), format: "int", spark: series(jobs, (x) => x.at, from, to, bucket) }),
      metric({ key: "jobsFromBookings", label: "Jobs from bookings", value: countIn(jobsFromBookings, from, to), prev: countIn(jobsFromBookings, prevFrom, prevTo), format: "int", spark: series(jobsFromBookings, (x) => x.at, from, to, bucket) }),
    ],
  };

  // ─── Stringer searches ────────────────────────────────────────────────────
  const searches = f.activity.filter((a) => a.kind === "stringer_search" && (!a.userId || !f.adminIds.has(a.userId)));
  const signedShare = (a: Date, b: Date) => {
    const xs = searches.filter((x) => inRange(x.at, a, b));
    return pct(xs.filter((x) => x.userId).length, xs.length);
  };
  const searchesOut = {
    cards: [
      metric({ key: "searches", label: "Stringer searches", value: countIn(searches, from, to), prev: countIn(searches, prevFrom, prevTo), format: "int", spark: series(searches, (x) => x.at, from, to, bucket) }),
      metric({ key: "signedShare", label: "Signed in", value: signedShare(from, to), prev: signedShare(prevFrom, prevTo), format: "pct", hint: "Share of searches made while signed in" }),
    ],
  };

  return { range: rangePayload(range), stickiness, recommendations, bookings: bookingsOut, rackets: racketsOut, reminders, searches: searchesOut };
}

export function registerEngagement(r: Router) {
  r.get(
    "/api/admin/cc/engagement",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      res.json(engagementPayload(f, rangeOf(req, f)));
    }),
  );
}
