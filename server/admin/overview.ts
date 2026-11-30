import type { Router } from "express";
import { asyncHandler } from "../auth";
import {
  ACCOUNT_TYPE_LABEL,
  activeUsers,
  activityTimes,
  countIn,
  inRange,
  loadFacts,
  mrrAt,
  payingSubjects,
  series,
  type AccountType,
} from "./facts";
import { metric, rangeOf, rangePayload } from "./http";
import { bucketsBetween, isoDay, nextBucket } from "@shared/admin-range";

/** Home: the headline cards, a live strip and what's new. */
export function registerOverview(r: Router) {
  r.get(
    "/api/admin/cc/overview",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      const range = rangeOf(req, f);
      const { from, to, prevFrom, prevTo, bucket } = range;
      const cust = f.customers;
      const signupAt = (u: { createdAt: Date }) => u.createdAt;
      const times = activityTimes(f);

      const signups = cust.filter((u) => inRange(u.createdAt, from, to)).length;
      const signupsPrev = cust.filter((u) => inRange(u.createdAt, prevFrom, prevTo)).length;
      const active = activeUsers(times, from, to).size;
      const activePrev = activeUsers(times, prevFrom, prevTo).size;
      // Active users per bucket (distinct within each bucket).
      const activeSpark = bucketsBetween(from, to, bucket).map((b) => ({ t: isoDay(b), v: activeUsers(times, b, nextBucket(b, bucket)).size }));

      const mrrEnd = mrrAt(f, new Date(Math.min(to.getTime(), Date.now())));
      const mrrPrevEnd = mrrAt(f, prevTo);
      const mrrSpark = bucketsBetween(from, to, bucket).map((b) => {
        const end = nextBucket(b, bucket);
        return { t: isoDay(b), v: mrrAt(f, new Date(Math.min(end.getTime(), Date.now()))) };
      });

      const realBookings = f.bookings.filter((b) => b.source !== "walk-in");
      const customerRuns = f.runs.filter((x) => !x.userId || !f.adminIds.has(x.userId));
      const businessSignups = (a: Date, b: Date) => cust.filter((u) => u.accountType !== "player" && inRange(u.createdAt, a, b)).length;

      const cards = [
        metric({ key: "signups", label: "Signups", value: signups, prev: signupsPrev, format: "int", spark: series(cust, signupAt, from, to, bucket) }),
        metric({ key: "active", label: "Active accounts", value: active, prev: activePrev, format: "int", spark: activeSpark, hint: "Did anything: setup, booking, bag, search or login" }),
        metric({ key: "mrr", label: "MRR", value: mrrEnd, prev: mrrPrevEnd, format: "cents", spark: mrrSpark, hint: "Monthly recurring revenue at list price, from the plan log" }),
        metric({
          key: "bookings",
          label: "App bookings",
          value: countIn(realBookings, from, to),
          prev: countIn(realBookings, prevFrom, prevTo),
          format: "int",
          spark: series(realBookings, (x) => x.at, from, to, bucket),
          hint: "Players booking a stringer through 10IS (walk-ins excluded)",
        }),
        metric({
          key: "recommendations",
          label: "AI setups",
          value: countIn(customerRuns, from, to),
          prev: countIn(customerRuns, prevFrom, prevTo),
          format: "int",
          spark: series(customerRuns, (x) => x.at, from, to, bucket),
        }),
        metric({
          key: "business",
          label: "New businesses",
          value: businessSignups(from, to),
          prev: businessSignups(prevFrom, prevTo),
          format: "int",
          spark: series(cust.filter((u) => u.accountType !== "player"), signupAt, from, to, bucket),
          hint: "Stringers, shops, retailers and brands",
        }),
        metric({
          key: "rackets",
          label: "Rackets saved",
          value: countIn(f.rackets, from, to),
          prev: countIn(f.rackets, prevFrom, prevTo),
          format: "int",
          spark: series(f.rackets, (x) => x.at, from, to, bucket),
        }),
        metric({
          key: "searches",
          label: "Stringer searches",
          value: countIn(f.activity.filter((a) => a.kind === "stringer_search"), from, to),
          prev: countIn(f.activity.filter((a) => a.kind === "stringer_search"), prevFrom, prevTo),
          format: "int",
          spark: series(f.activity.filter((a) => a.kind === "stringer_search"), (x) => x.at, from, to, bucket),
        }),
      ];

      const now = Date.now();
      const live = {
        activeLastHour: activeUsers(times, new Date(now - 3_600_000), new Date(now + 1)).size,
        activeToday: activeUsers(times, new Date(now - 86_400_000), new Date(now + 1)).size,
        bookingsOpen: f.bookings.filter((b) => ["requested", "accepted", "in_progress", "ready"].includes(b.status)).length,
        totalCustomers: cust.length,
        payingAccounts: payingSubjects(f, new Date()),
      };

      const byType = (Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[]).map((t) => ({
        type: t,
        label: ACCOUNT_TYPE_LABEL[t],
        total: cust.filter((u) => u.accountType === t).length,
        inRange: cust.filter((u) => u.accountType === t && inRange(u.createdAt, from, to)).length,
      }));

      // Where new signups came from (city-level home area).
      const cityCounts = new Map<string, { city: string; state: string; n: number }>();
      for (const u of cust) {
        if (!u.homeCity || !u.homeState || !inRange(u.createdAt, from, to)) continue;
        const k = `${u.homeCity}|${u.homeState}`;
        const c = cityCounts.get(k) ?? { city: u.homeCity, state: u.homeState, n: 0 };
        c.n++;
        cityCounts.set(k, c);
      }
      const topCities = [...cityCounts.values()].sort((a, b) => b.n - a.n).slice(0, 6);

      const recent = [...cust]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 8)
        .map((u) => ({
          id: u.id,
          name: u.name,
          accountType: u.accountType,
          planLabel: u.planLabel,
          city: u.homeCity,
          state: u.homeState,
          createdAt: u.createdAt.toISOString(),
        }));

      // Signups this period vs the one before, bucket by bucket, for the compare chart.
      const signupTrend = {
        current: series(cust, signupAt, from, to, bucket),
        previous: series(cust, signupAt, prevFrom, prevTo, bucket),
      };

      res.json({ range: rangePayload(range), cards, live, byType, topCities, recent, signupTrend });
    }),
  );
}
