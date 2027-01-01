import type { Request, Router } from "express";
import { asyncHandler } from "../auth";
import { rawQuery } from "../db";
import { invalidateFacts } from "./facts";

/**
 * Numbers check: recompute the dashboard's figures with plain SQL (independent of
 * facts.ts) and compare them with what the dashboard API actually returns, plus
 * cross-checks that the same number agrees across sections. Read-only.
 *
 * The API side is fetched over HTTP from this same server with the admin's own
 * session, so it exercises exactly what the pages show.
 */

export interface Check {
  group: string;
  check: string;
  api: number | null;
  expected: number | null;
  ok: boolean;
  basis: "sql" | "cross-check";
}

type Api = (path: string) => Promise<any>;

const CUST = `u.is_admin = false`;
const isOwner = `(exists (select 1 from shops s where s.owner_user_id = u.id) or exists (select 1 from brands b where b.owner_user_id = u.id))`;

async function one(text: string, params: unknown[] = []): Promise<number> {
  const rows = await rawQuery(text, params);
  const v = rows[0] ? Object.values(rows[0])[0] : 0;
  return Number(v ?? 0);
}

const card = (cards: Array<{ key: string; value: number; prev: number | null }> | undefined, key: string) => cards?.find((c) => c.key === key);

export async function runChecks(api: Api): Promise<Check[]> {
  const out: Check[] = [];
  const add = (group: string, check: string, apiValue: number | null | undefined, expected: number, basis: Check["basis"] = "sql", tolerance = 0) => {
    const a = apiValue == null ? null : Number(apiValue);
    out.push({ group, check, api: a, expected, basis, ok: a != null && Number.isFinite(a) && Math.abs(a - expected) <= tolerance });
  };

  // ─── Home, for three ranges ────────────────────────────────────────────────
  for (const range of ["all", "30d", "7d"]) {
    const o = await api(`/api/admin/cc/overview?range=${range}`);
    const p = [new Date(o.range.from), new Date(o.range.to)];
    const prev = [new Date(o.range.prevFrom), new Date(o.range.from)];
    const g = `Home · ${o.range.label}`;
    const between = (col = "created_at") => `${col} >= $1 and ${col} < $2`;
    add(g, "Signups", card(o.cards, "signups")?.value, await one(`select count(*) from users u where ${CUST} and ${between("u.created_at")}`, p));
    add(g, "Signups, previous period", card(o.cards, "signups")?.prev, await one(`select count(*) from users u where ${CUST} and ${between("u.created_at")}`, prev));
    add(g, "App bookings", card(o.cards, "bookings")?.value, await one(`select count(*) from bookings where source <> 'walk-in' and ${between()}`, p));
    add(
      g,
      "AI setups",
      card(o.cards, "recommendations")?.value,
      await one(`select count(*) from recommendation_runs r left join users u on u.id = r.user_id where (u.id is null or u.is_admin = false) and ${between("r.created_at")}`, p),
    );
    add(g, "Rackets saved", card(o.cards, "rackets")?.value, await one(`select count(*) from saved_rackets r join users u on u.id = r.user_id where ${CUST} and ${between("r.created_at")}`, p));
    add(g, "Stringer searches", card(o.cards, "searches")?.value, await one(`select count(*) from activity_events a left join users u on u.id = a.user_id where a.kind = 'stringer_search' and (u.id is null or u.is_admin = false) and ${between("a.created_at")}`, p));
    add(g, "New businesses", card(o.cards, "business")?.value, await one(`select count(*) from users u where ${CUST} and ${between("u.created_at")} and ${isOwner}`, p));
    add(
      g,
      "Active accounts",
      card(o.cards, "active")?.value,
      await one(
        `with t(uid, at) as (
           select user_id, created_at from recommendation_runs
           union all select player_user_id, created_at from bookings
           union all select user_id, created_at from saved_rackets
           union all select user_id, created_at from string_jobs
           union all select user_id, created_at from activity_events
           union all select id, created_at from users
           union all select id, last_seen_at from users
           union all select s.owner_user_id, b.created_at from bookings b join shops s on s.id = b.shop_id
         )
         select count(distinct t.uid) from t join users u on u.id = t.uid where ${CUST} and t.at >= $1 and t.at < $2`,
        p,
      ),
    );
  }

  const o = await api(`/api/admin/cc/overview?range=30d`);
  const p30 = [new Date(o.range.from), new Date(o.range.to)];
  const all = await api(`/api/admin/cc/overview?range=all`);
  const accounts = await one(`select count(*) from users u where ${CUST}`);
  add("Accounts", "Total accounts", all.live.totalCustomers, accounts);
  add("Accounts", "Open bookings", all.live.bookingsOpen, await one(`select count(*) from bookings where status in ('requested','accepted','in_progress','ready')`));
  for (const t of all.byType as Array<{ type: string; label: string; total: number }>) {
    const kind = t.type === "retailer" ? "retailer" : t.type === "racket_brand" ? "racket" : "string";
    const sql =
      t.type === "stringer"
        ? `select count(*) from users u where ${CUST} and exists (select 1 from shops s where s.owner_user_id = u.id)`
        : t.type === "player"
          ? `select count(*) from users u where ${CUST} and not ${isOwner}`
          : `select count(*) from users u where ${CUST} and not exists (select 1 from shops s where s.owner_user_id = u.id) and exists (select 1 from brands b where b.owner_user_id = u.id and b.kind = '${kind}')`;
    add("Accounts", t.label, t.total, await one(sql));
  }

  // MRR: latest logged plan per account, plus paid plans that predate the log at list price.
  const mrrSql =
    (await one(
      `select coalesce(sum(mrr_cents),0) from (
         select distinct on (subject_type, subject_id) mrr_cents from plan_events
         where created_at <= now() order by subject_type, subject_id, created_at desc, id desc) x`,
    )) +
    (await one(`select count(*) * 3900 from shops s where s.plan = 'pro' and not exists (select 1 from plan_events e where e.subject_type='shop' and e.subject_id=s.id)`)) +
    (await one(
      `select coalesce(sum(case b.plan when 'insights' then 49000 when 'partner' then 199000 else 0 end),0) from brands b where b.plan <> 'free' and not exists (select 1 from plan_events e where e.subject_type='brand' and e.subject_id=b.id)`,
    )) +
    (await one(
      `select coalesce(sum(case u.tier when 'pro' then 699 when 'club' then 1299 else 0 end),0) from users u where ${CUST} and u.tier <> 'free' and u.stripe_subscription_id is not null and not exists (select 1 from plan_events e where e.subject_type='user' and e.subject_id=u.id)`,
    ));
  add("Revenue", "MRR on Home", card(all.cards, "mrr")?.value, mrrSql);

  // ─── Sections ──────────────────────────────────────────────────────────────
  const rev = await api(`/api/admin/cc/revenue?range=30d`);
  add("Revenue", "MRR on Revenue", card(rev.cards, "mrr")?.value, mrrSql);
  add("Revenue", "ARR = MRR × 12", card(rev.cards, "arr")?.value, mrrSql * 12);
  add("Revenue", "Movements roll forward (start + changes = end)", rev.movements?.total?.balanced ? 1 : 0, 1, "cross-check");

  const cust = await api(`/api/admin/cc/customers?range=30d&pageSize=1`);
  add("Customers", "All accounts", cust.totals?.all, accounts);
  add("Customers", "With a home area", cust.totals?.withLocation, await one(`select count(*) from users u where ${CUST} and u.home_city is not null`));
  add("Customers", "Product-news opt-ins", cust.totals?.marketingOptIn, await one(`select count(*) from users u where ${CUST} and u.email_marketing and u.unsubscribed_at is null`));
  add("Customers", "New in 30 days = Home signups", cust.totals?.inRange, card(o.cards, "signups")?.value ?? -1, "cross-check");
  const activatedSql = await one(
    `select count(*) from users u where ${CUST} and u.reminder_enabled and u.unsubscribed_at is null and exists (select 1 from saved_rackets r where r.user_id = u.id and r.reminder_enabled)`,
  );
  add("Customers", "Activated (racket + reminders on)", cust.totals?.activated, activatedSql);
  add("Customers", "With a signup source", cust.totals?.withSource, await one(`select count(*) from users u where ${CUST} and coalesce(u.signup_source, u.signup_medium, u.signup_campaign) is not null`));
  const sum = (rows: Array<Record<string, number>> | undefined, k: string) => (rows ?? []).reduce((a, x) => a + Number(x[k] ?? 0), 0);
  add("Customers", "Signups by source add up to all accounts", sum(cust.bySource, "total"), accounts, "cross-check");
  add("Customers", "Signups by source, 30 days = Home signups", sum(cust.bySource, "inRange"), card(o.cards, "signups")?.value ?? -1, "cross-check");
  add("Customers", "Activated by source add up", sum(cust.bySource, "activatedTotal"), activatedSql, "cross-check");
  add("Customers", "Campaign rows add up to all accounts", sum(cust.byCampaign, "total"), accounts, "cross-check");

  const invited = await api(`/api/admin/cc/invited-stringers`);
  const invFrom = `stringer_invites i left join users u on u.id = i.inviter_user_id where (u.id is null or u.is_admin = false)`;
  add("Invited stringers", "Invites", invited.totals?.invites, await one(`select count(*) from ${invFrom}`));
  add("Invited stringers", "Opens", invited.totals?.opens, await one(`select coalesce(sum(i.opens), 0) from ${invFrom}`));
  // Rows without any place id are grouped by name + address in JS; count those from the API.
  const placed = await one(
    `select count(distinct coalesce(i.place_id, s.stringer_place_id)) from stringer_invites i left join saved_stringers s on s.id = i.saved_stringer_id left join users u on u.id = i.inviter_user_id where (u.id is null or u.is_admin = false) and coalesce(i.place_id, s.stringer_place_id) is not null`,
  );
  add("Invited stringers", "Places invited", (invited.rows ?? []).filter((x: { placeId: string | null }) => x.placeId).length, placed);

  const mk = await api(`/api/admin/cc/markets?range=30d&level=state`);
  add("Markets", "Shops", mk.totals?.shops, await one(`select count(*) from shops`));
  add("Markets", "App bookings, 30 days = Home", mk.totals?.bookings, card(o.cards, "bookings")?.value ?? -1, "cross-check");
  add("Markets", "Stringer searches, 30 days", mk.totals?.searches, await one(`select count(*) from activity_events a left join users u on u.id = a.user_id where a.kind = 'stringer_search' and (u.id is null or u.is_admin = false) and a.created_at >= $1 and a.created_at < $2`, p30));
  const mkCity = await api(`/api/admin/cc/markets?range=30d&level=city`);
  const mkZip = await api(`/api/admin/cc/markets?range=30d&level=zip`);
  add("Markets", "Players: city view = state view", mkCity.totals?.players, mk.totals?.players ?? -1, "cross-check");
  add("Markets", "Players: ZIP view = state view", mkZip.totals?.players, mk.totals?.players ?? -1, "cross-check");

  const en = await api(`/api/admin/cc/engagement?range=30d`);
  add("Engagement", "App bookings = Home", card(en.bookings?.cards, "app")?.value, card(o.cards, "bookings")?.value ?? -1, "cross-check");
  add("Engagement", "Walk-ins", card(en.bookings?.cards, "walkins")?.value, await one(`select count(*) from bookings where source = 'walk-in' and created_at >= $1 and created_at < $2`, p30));
  add("Engagement", "AI setups = Home", card(en.recommendations?.cards, "runs")?.value, card(o.cards, "recommendations")?.value ?? -1, "cross-check");
  add("Engagement", "Rackets saved", card(en.rackets?.cards, "new")?.value, await one(`select count(*) from saved_rackets r join users u on u.id = r.user_id where ${CUST} and r.created_at >= $1 and r.created_at < $2`, p30));
  add("Engagement", "Rackets in bags", card(en.rackets?.cards, "total")?.value, await one(`select count(*) from saved_rackets r join users u on u.id = r.user_id where ${CUST} and r.created_at < least($1::timestamp, now()::timestamp)`, [p30[1]]));
  add("Engagement", "Reminder emails", card(en.reminders?.cards, "sent")?.value, await one(`select count(*) from email_events where kind = 'sent' and category = 'reminders' and created_at >= $1 and created_at < $2`, p30));
  add("Engagement", "String jobs logged", card(en.reminders?.cards, "jobs")?.value, await one(`select count(*) from string_jobs where created_at >= $1 and created_at < $2`, p30));

  const em = await api(`/api/admin/cc/email?range=30d`);
  add("Email", "Emails sent", card(em.cards, "sends")?.value, await one(`select count(*) from email_events where kind = 'sent' and created_at >= $1 and created_at < $2`, p30));
  add("Email", "Unsubscribes", card(em.cards, "unsubscribes")?.value, await one(`select count(*) from email_events where kind = 'unsubscribe' and created_at >= $1 and created_at < $2`, p30));

  const inv = await api(`/api/admin/cc/investors`);
  add("Investors", "Total accounts", inv.headline?.totalAccounts, accounts);
  add("Investors", "MRR = Revenue", inv.headline?.mrrCents, mrrSql, "cross-check");

  await checkVisitors(api, add);

  return out;
}

/**
 * Visitors: the page counts with grouped SQL, so this reads the raw visits and counts them one by one.
 * People keep arriving while it runs, so both sides stop at the moment the page was worked out.
 */
async function checkVisitors(api: Api, add: (group: string, check: string, api: number | null | undefined, expected: number, basis?: Check["basis"], tolerance?: number) => void) {
  for (const range of ["all", "30d", "7d", "today"]) {
    const v = await api(`/api/admin/cc/visitors?range=${range}`);
    const g = `Visitors · ${v.range.label}`;
    const iso = (t: string) => t.slice(0, -1);
    const read = (from: string, until: string) => rawQuery(`select v.*, (select count(*) from site_page_views p where p.visit_id = v.id) as opened from site_visits v where v.started_at >= $1::text::timestamp and v.started_at <= $2::text::timestamp`, [iso(from), iso(until)]);
    const end = v.generatedAt < v.range.to ? v.generatedAt : v.range.to;
    const everything = await read(v.range.from, end);
    const rows = everything.filter((x) => x.excluded === null);
    const people = (xs: typeof rows) => new Set(xs.map((x) => x.visitor_key)).size;
    add(g, "Visitors", v.totals.visitors, people(rows));
    add(g, "Visits", v.totals.visits, rows.length);
    // A page opened while this runs can land on a visit that is already counted.
    const live = rows.some((x) => Date.now() - new Date(x.last_seen_at as string).getTime() < 60_000) ? 5 : 0;
    add(g, "Page views", v.totals.views, rows.reduce((a, x) => a + Number(x.opened), 0), "sql", live);
    add(g, "Left out: bots and our own", v.leftOut.bots + v.leftOut.team, everything.length - rows.length);
    add(g, "The chart adds up to the visits", v.series.reduce((a: number, x: { cur: { visits: number } | null }) => a + (x.cur?.visits ?? 0), 0), v.totals.visits, "cross-check");
    add(g, "Devices add up to the visitors", v.device.reduce((a: number, x: { visitors: number }) => a + x.visitors, 0), v.totals.visitors, "cross-check");
    add(g, "The path and members add up to the visitors", v.path.visited + v.path.members, v.totals.visitors, "cross-check");
    const joined = people(rows.filter((x) => x.signed_up));
    add(g, "Made an account", v.path.accounts + v.path.direct, joined);
    if (v.previous) {
      const len = new Date(end).getTime() - new Date(v.range.from).getTime();
      const before = (await read(v.range.prevFrom, new Date(new Date(v.range.prevFrom).getTime() + len).toISOString())).filter((x) => x.excluded === null);
      add(g, "Visitors, period before", v.previous.visitors, people(before));
    }
  }
}

export function registerReconcile(r: Router) {
  r.get(
    "/api/admin/cc/reconcile",
    asyncHandler(async (req: Request, res) => {
      invalidateFacts();
      // Call this same server back on the address the request arrived at, as the same admin.
      const port = req.socket.localPort;
      const raw = (req.socket.localAddress ?? "127.0.0.1").replace(/^::ffff:/, "");
      const base = `http://${raw.includes(":") ? `[${raw}]` : raw}:${port}`;
      const cookie = req.headers.cookie ?? "";
      const api: Api = async (path) => {
        const resp = await fetch(`${base}${path}`, { headers: { cookie } });
        if (!resp.ok) throw Object.assign(new Error(`${path} returned ${resp.status}`), { status: 502, expose: true });
        return resp.json();
      };
      const checks = await runChecks(api);
      res.json({ ranAt: new Date().toISOString(), passed: checks.filter((c) => c.ok).length, total: checks.length, checks });
    }),
  );
}
