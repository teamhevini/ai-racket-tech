import type { Router } from "express";
import { bucketsBetween, isoDay, nextBucket } from "@shared/admin-range";
import { asyncHandler } from "../auth";
import { ACCOUNT_TYPE_LABEL, activeUsers, activityTimes, DAY_MS, inRange, loadFacts, mrrAt, payingSubjects, type AccountType, type Facts } from "./facts";
import { toCsv } from "./http";

/**
 * Investors: one screenshot-ready page on a fixed trailing 12 months (monthly).
 * Ignores the range picker so the numbers in a deck don't depend on UI state.
 */

/** Compound monthly growth rate in %: (end/start)^(1/n) − 1, n = monthly steps. Null when start is 0. */
export function cmgr(start: number, end: number, n: number): number | null {
  if (!(start > 0) || !(n > 0) || end < 0) return null;
  return (Math.pow(end / start, 1 / n) - 1) * 100;
}

/** The same instant k calendar months earlier (day clamped to the month's length). */
export function monthsBefore(t: Date, k: number): Date {
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth() - k;
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(t.getUTCDate(), dim), t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds()));
}

const TYPES = Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[];
const FILLED = new Set(["accepted", "in_progress", "ready", "collected"]);
const monthKey = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();
const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

export function investorsData(f: Facts, now = new Date()) {
  const cust = f.customers;
  const times = activityTimes(f);
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const months = bucketsBetween(start, new Date(now.getTime() + 1), "month");
  const endOf = (m: Date) => new Date(Math.min(nextBucket(m, "month").getTime(), now.getTime()));
  const accountsAt = (t: Date) => cust.reduce((n, u) => n + (u.createdAt <= t ? 1 : 0), 0);

  // ── Headline ──
  const mrrNow = mrrAt(f, now);
  const accountsNow = cust.length;
  const growth = (k: number) => {
    const t = monthsBefore(now, k);
    return { accounts: cmgr(accountsAt(t), accountsNow, k), mrr: cmgr(mrrAt(f, t), mrrNow, k) };
  };
  const g1 = growth(1);
  const g3 = growth(3);
  const g6 = growth(6);
  const headline = {
    totalAccounts: accountsNow,
    mau: activeUsers(times, new Date(now.getTime() - 30 * DAY_MS), new Date(now.getTime() + 1)).size,
    mrrCents: mrrNow,
    arrCents: mrrNow * 12,
    payingAccounts: payingSubjects(f, now),
    momAccounts: g1.accounts,
    momMrr: g1.mrr,
    cmgrAccounts3: g3.accounts,
    cmgrAccounts6: g6.accounts,
    cmgrMrr3: g3.mrr,
    cmgrMrr6: g6.mrr,
    // Trailing 30 days, so the 1st of the month doesn't read as $0.
    gmv30Cents: f.bookings
      .filter((b) => b.status === "collected" && (b.collectedAt ?? b.at).getTime() > now.getTime() - 30 * DAY_MS)
      .reduce((a, b) => a + (b.priceCents ?? 0), 0),
  };

  // ── Monthly series ──
  const series = months.map((m) => {
    const e = endOf(m);
    const next = nextBucket(m, "month");
    const signups: Record<AccountType, number> = { player: 0, stringer: 0, string_brand: 0, racket_brand: 0, retailer: 0 };
    for (const u of cust) if (inRange(u.createdAt, m, next)) signups[u.accountType]++;
    // Only accounts that existed by month end (seeded rows can predate their owner's signup).
    const active = new Set([...activeUsers(times, m, next)].filter((id) => (f.userById.get(id)?.createdAt ?? next) < next));
    const userType = (id: number) => f.userById.get(id)?.accountType;
    const activePlayers = [...active].filter((id) => userType(id) === "player").length;

    const bk = f.bookings.filter((b) => inRange(b.at, m, next));
    const app = bk.filter((b) => b.source !== "walk-in");
    const shopsLive = f.shops.filter((s) => s.createdAt < next);
    const booked = new Set(bk.map((b) => b.shopId));
    const activeShops = shopsLive.filter((s) => booked.has(s.id) || s.acceptingBookings).length;
    const shopsWithBooking = shopsLive.filter((s) => booked.has(s.id)).length;
    const decided = app.filter((b) => b.status !== "requested");
    const filled = app.filter((b) => FILLED.has(b.status)).length;
    return {
      t: isoDay(m),
      label: monthLabel.format(m),
      accounts: accountsAt(e),
      signups,
      mau: active.size,
      mrrCents: mrrAt(f, e),
      liquidity: {
        activePlayers,
        activeShops,
        playersPerShop: activeShops ? activePlayers / activeShops : null,
        appBookings: app.length,
        bookingRate: activePlayers ? (app.length / activePlayers) * 100 : null,
        fillRate: decided.length ? (filled / decided.length) * 100 : null,
        utilisation: shopsLive.length ? (shopsWithBooking / shopsLive.length) * 100 : null,
        gmvCents: bk.filter((b) => b.status === "collected").reduce((a, b) => a + (b.priceCents ?? 0), 0),
      },
    };
  });

  // ── Retention cohorts: signup month × months since signup, % active ──
  const activeMonths = new Map<number, Set<number>>();
  for (const t of times) {
    let s = activeMonths.get(t.userId);
    if (!s) activeMonths.set(t.userId, (s = new Set()));
    s.add(monthKey(t.at));
  }
  const nowKey = monthKey(now);
  const cohorts = months
    .map((m) => {
      const k0 = monthKey(m);
      const members = cust.filter((u) => monthKey(u.createdAt) === k0);
      const values: Array<number | null> = [];
      for (let k = k0; k <= nowKey; k++) {
        const n = members.reduce((a, u) => a + (activeMonths.get(u.id)?.has(k) ? 1 : 0), 0);
        values.push(members.length ? (n / members.length) * 100 : null);
      }
      return { cohort: monthLabel.format(m), t: isoDay(m), size: members.length, values };
    })
    .filter((c) => c.size > 0);

  return { asOf: now.toISOString(), headline, series, cohorts };
}

function csv(d: ReturnType<typeof investorsData>) {
  const pct = (v: number | null) => (v == null ? "" : v.toFixed(1));
  const usd = (c: number) => (c / 100).toFixed(2);
  const rows: unknown[][] = [
    [
      "Month",
      "Total accounts",
      ...TYPES.map((t) => `New ${ACCOUNT_TYPE_LABEL[t].toLowerCase()}`),
      "MAU",
      "MRR (USD)",
      "Active players",
      "Active shops",
      "Players per active shop",
      "Booking rate %",
      "Fill rate %",
      "Shop utilisation %",
      "GMV collected (USD)",
    ],
  ];
  for (const s of d.series) {
    const l = s.liquidity;
    rows.push([
      s.t.slice(0, 7),
      s.accounts,
      ...TYPES.map((t) => s.signups[t]),
      s.mau,
      usd(s.mrrCents),
      l.activePlayers,
      l.activeShops,
      l.playersPerShop == null ? "" : l.playersPerShop.toFixed(2),
      pct(l.bookingRate),
      pct(l.fillRate),
      pct(l.utilisation),
      usd(l.gmvCents),
    ]);
  }
  return toCsv(rows);
}

export function registerInvestors(r: Router) {
  r.get(
    "/api/admin/cc/investors",
    asyncHandler(async (_req, res) => {
      res.json(investorsData(await loadFacts()));
    }),
  );
  r.get(
    "/api/admin/cc/investors.csv",
    asyncHandler(async (_req, res) => {
      const d = investorsData(await loadFacts());
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="10is-investors-${d.asOf.slice(0, 10)}.csv"`);
      res.send(csv(d));
    }),
  );
}
