import type { Router } from "express";
import { sql, type SQL } from "drizzle-orm";
import { resolveRange, startOfUtcDay } from "@shared/admin-range";
import { pageLabel } from "@shared/site-pages";
import { asyncHandler } from "../auth";
import { db } from "../db";
import { rangePayload } from "./http";

/**
 * Visitors: who comes to the public site, from where, and how far they get.
 * Everything is counted from site_visits (server/visits/record.ts). Bots and our own devices are
 * marked there and left out here. What each number means is in docs/command-centre.md.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Timestamps are stored as UTC without a zone. */
const at = (d: Date) => sql.raw(`'${d.toISOString().slice(0, -1)}'::timestamp`);
type Row = Record<string, any>;
const rows = async (q: SQL) => ((await db.execute(q)) as unknown as { rows: Row[] }).rows;
const one = async (q: SQL) => (await rows(q))[0];

const SOURCE = sql.raw(`(source_type || '|' || source || '|' || coalesce(source_detail, ''))`);
const ONLY: Record<string, SQL> = { source: SOURCE, country: sql.raw(`coalesce(country, '')`), device: sql.raw("device"), browser: sql.raw("browser") };

const VISITORS = sql.raw("count(distinct visitor_key)::int");
const TOTALS = sql.raw(`count(distinct visitor_key)::int as visitors, count(*)::int as visits, coalesce(sum(page_views), 0)::int as views,
  (percentile_cont(0.5) within group (order by seconds))::float as time,
  (avg(case when page_views = 1 and not setup_done and not signed_up then 100.0 else 0 end))::float as bounce`);

export interface VisitTotals {
  visitors: number;
  visits: number;
  views: number;
  /** Pages per visit, median seconds and % who left after one page. Null when there were no visits. */
  per: number | null;
  time: number | null;
  bounce: number | null;
}
const totalsOf = (r: Row | undefined): VisitTotals => ({
  visitors: r?.visitors ?? 0,
  visits: r?.visits ?? 0,
  views: r?.views ?? 0,
  per: r?.visits ? r.views / r.visits : null,
  time: r?.visits ? r.time : null,
  bounce: r?.visits ? r.bounce : null,
});

export function registerVisitors(r: Router) {
  r.get(
    "/api/admin/cc/visitors",
    asyncHandler(async (req, res) => {
      const q = req.query as Record<string, unknown>;
      const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 400) : undefined);
      const now = new Date();
      const began = await one(sql`select min(started_at)::text as first, max(last_seen_at)::text as last from site_visits`);
      const utc = (t: string | null) => (t ? new Date(`${t.replace(" ", "T")}Z`) : null);
      const first = utc(began.first);
      const last = utc(began.last);

      const range = resolveRange({ range: str(q.range), from: str(q.from), to: str(q.to) }, now, first ?? now);
      const { from, prevFrom } = range;
      // Like with like: a day that is half over is compared with half of the day before.
      const to = new Date(Math.min(range.to.getTime(), now.getTime() + 1));
      const prevTo = new Date(prevFrom.getTime() + Math.max(0, to.getTime() - from.getTime()));
      const compare = range.preset !== "all" && !!first && prevFrom >= first;

      const value = str(q.value);
      const asked = str(q.only);
      const only = asked && Object.hasOwn(ONLY, asked) && value !== undefined ? asked : undefined;
      const filter = only ? sql`and ${ONLY[only]} = ${value}` : sql``;
      const during = (a: Date, b: Date) => sql`excluded is null and started_at >= ${at(a)} and started_at < ${at(b)}`;
      const where = sql`${during(from, to)} ${filter}`;

      // ─── Over time ──────────────────────────────────────────────────────────
      const hourly = range.to.getTime() - from.getTime() <= DAY;
      const edges: Date[] = [];
      for (let t = from.getTime(); t < range.to.getTime(); ) {
        edges.push(new Date(t));
        const d = new Date(t);
        t = hourly ? t + HOUR : range.bucket === "month" ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) : t + (range.bucket === "week" ? 7 : 1) * DAY;
      }
      const shift = from.getTime() - prevFrom.getTime();
      const buckets = async (a: Date, b: Date, back: number) => {
        const marks = sql.join(edges.map((e) => at(new Date(e.getTime() - back))), sql`, `);
        const found = await rows(sql`select width_bucket(started_at, array[${marks}]) as n, ${TOTALS} from site_visits where ${during(a, b)} ${filter} group by 1`);
        return new Map(found.map((x) => [Number(x.n) - 1, totalsOf(x)]));
      };

      const list = (col: SQL) => rows(sql`select ${col} as key, ${VISITORS} as visitors from site_visits where ${where} group by 1 order by 2 desc, 1 limit 100`);
      const today = startOfUtcDay(now);
      const end = new Date(now.getTime() + 1);
      const day = (a: Date, b: Date) => one(sql`select ${VISITORS} as n from site_visits where ${during(a, b)}`);

      const [total, prev, cur, before, path, sources, viewed, landed, left, country, device, browser, out, live, todayN, yesterdayN, paid, pace] = await Promise.all([
        one(sql`select ${TOTALS} from site_visits where ${where}`),
        compare ? one(sql`select ${TOTALS} from site_visits where ${during(prevFrom, prevTo)} ${filter}`) : undefined,
        buckets(from, to, 0),
        compare ? buckets(prevFrom, from, shift) : undefined,
        // Members who were already logged in aren't on their way to an account, so they stay out of the path.
        one(sql`
          with p as (
            select bool_or(signed_in) as member, bool_or(signed_up) as joined, bool_or(setup_started or setup_done) as started, bool_or(setup_done) as got
            from site_visits where ${where} group by visitor_key)
          select count(*) filter (where joined or not member)::int as visited, count(*) filter (where started and (joined or not member))::int as started,
            count(*) filter (where got and (joined or not member))::int as got, count(*) filter (where got and joined)::int as accounts,
            count(*) filter (where joined and not got)::int as direct, count(*) filter (where member and not joined)::int as members from p`),
        rows(sql`
          select ${SOURCE} as key, source_type as type, source as label, source_detail as detail, ${VISITORS} as visitors,
            (count(distinct visitor_key) filter (where setup_done))::int as setups, (count(distinct visitor_key) filter (where signed_up))::int as accounts
          from site_visits where ${where} group by source_type, source, source_detail order by visitors desc, key limit 200`),
        rows(sql`select p.page as key, count(distinct v.visitor_key)::int as visitors from site_page_views p join site_visits v on v.id = p.visit_id where ${where} group by 1 order by 2 desc, 1 limit 100`),
        list(sql.raw("landing_page")),
        list(sql.raw("exit_page")),
        list(sql.raw("coalesce(country, '')")),
        list(sql.raw("device")),
        list(sql.raw("browser")),
        rows(sql`select excluded as key, count(*)::int as n from site_visits where excluded is not null and started_at >= ${at(from)} and started_at < ${at(to)} group by 1`),
        one(sql`select ${VISITORS} as n from site_visits where excluded is null and last_seen_at >= ${at(new Date(now.getTime() - 5 * 60_000))}`),
        day(today, end),
        day(new Date(today.getTime() - DAY), new Date(end.getTime() - DAY)),
        // Accounts remember their kind of source and the day, so paying later still counts for them.
        rows(sql`
          select u.signup_visit->>'source' as key, count(*)::int as n, (count(*) filter (where (u.signup_visit->>'setup')::boolean))::int as via_setup from users u
          where u.is_admin = false and u.signup_visit->>'day' >= ${from.toISOString().slice(0, 10)} and u.signup_visit->>'day' < ${range.to.toISOString().slice(0, 10)}
            and exists (select 1 from plan_events e where e.subject_type = 'user' and e.subject_id = u.id and e.to_plan <> 'free' and e.source <> 'admin')
          group by 1`),
        one(sql`select count(*)::int as n from site_visits where excluded is null and started_at >= ${at(new Date(now.getTime() - 15 * DAY))}`),
      ]);

      // Zero visitors and a broken counter look the same, so say when it has been quiet for far too long.
      const days = first ? Math.min(15, (now.getTime() - first.getTime()) / DAY) : 0;
      const perDay = days >= 3 ? pace.n / days : 0;
      const quiet = last ? (now.getTime() - last.getTime()) / HOUR : 0;
      const stopped = pace.n >= 20 && quiet > Math.max(12, (5 * 24) / perDay) ? { hours: Math.floor(quiet), perDay: Math.round(perDay) } : null;

      const paidFor = (key: string, col: "n" | "via_setup") => paid.find((x) => x.key === key)?.[col] ?? 0;
      const named = (xs: Row[]) => xs.map((x) => ({ key: x.key, label: pageLabel(x.key), visitors: x.visitors }));
      const plain = (xs: Row[]) => xs.map((x) => ({ key: x.key, visitors: x.visitors }));
      const leftOut = (k: string) => out.find((x) => x.key === k)?.n ?? 0;

      res.json({
        range: rangePayload(range),
        startedAt: first?.toISOString() ?? null,
        generatedAt: now.toISOString(),
        compare,
        stopped,
        live: {
          now: live.n,
          today: todayN.n,
          // Only when yesterday was counted from the start.
          yesterday: first && first.getTime() <= today.getTime() - DAY ? yesterdayN.n : null,
        },
        totals: totalsOf(total),
        previous: compare ? totalsOf(prev) : null,
        series: edges.map((e, i) => ({ t: e.toISOString(), cur: e > now ? null : cur.get(i) ?? totalsOf(undefined), prev: before ? before.get(i) ?? totalsOf(undefined) : null })),
        hourly,
        path: {
          visited: path.visited,
          started: path.started,
          got: path.got,
          accounts: path.accounts,
          // Accounts don't store a country or device, so paying can only be split by source.
          paid: only === "source" ? paidFor(value ?? "", "via_setup") : only ? null : paid.reduce((a, x) => a + x.via_setup, 0),
          direct: path.direct,
          members: path.members,
        },
        sources: sources.map((x) => ({ key: x.key, type: x.type, label: x.label, detail: x.detail, visitors: x.visitors, setups: x.setups, accounts: x.accounts, paid: paidFor(x.key, "n") })),
        pages: { viewed: named(viewed), landed: named(landed), left: named(left) },
        country: plain(country),
        device: plain(device),
        browser: plain(browser),
        leftOut: { bots: leftOut("bot"), team: leftOut("team") },
      });
    }),
  );
}
