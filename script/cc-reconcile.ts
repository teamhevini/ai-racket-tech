/**
 * Command centre reconciliation: recompute the headline numbers straight from
 * Postgres with plain SQL (independent of server/admin/facts.ts) and compare them
 * with what the running dashboard API returns for the same database.
 *
 *   DATABASE_URL=… CC_URL=https://… CC_EMAIL=admin@example.com CC_PASSWORD=… npx tsx script/cc-reconcile.ts
 *
 * Read-only: it only runs SELECTs and GETs (plus one login). Exits 1 on any mismatch.
 */
import pg from "pg";

const { DATABASE_URL, CC_URL, CC_EMAIL, CC_PASSWORD } = process.env;
if (!DATABASE_URL || !CC_URL || !CC_EMAIL || !CC_PASSWORD) {
  console.error("Set DATABASE_URL, CC_URL, CC_EMAIL and CC_PASSWORD.");
  process.exit(2);
}

const pool = new pg.Pool({ connectionString: DATABASE_URL, ssl: DATABASE_URL.includes("railway") || DATABASE_URL.includes("rlwy") ? { rejectUnauthorized: false } : undefined });
const one = async (sql: string, params: unknown[] = []) => Number(Object.values((await pool.query(sql, params)).rows[0] ?? { v: 0 })[0] ?? 0);

let cookie = "";
async function login() {
  const res = await fetch(`${CC_URL}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: CC_EMAIL, password: CC_PASSWORD }) });
  if (!res.ok) throw new Error(`login failed: ${res.status}`);
  cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
}
async function api<T = any>(path: string): Promise<T> {
  const res = await fetch(`${CC_URL}${path}`, { headers: { cookie } });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

const results: Array<{ check: string; api: number | string; sql: number | string; ok: boolean }> = [];
function check(name: string, apiValue: number | undefined | null, sqlValue: number, tolerance = 0) {
  const a = Number(apiValue ?? NaN);
  results.push({ check: name, api: apiValue ?? "missing", sql: sqlValue, ok: Number.isFinite(a) && Math.abs(a - sqlValue) <= tolerance });
}
const card = (cards: Array<{ key: string; value: number; prev: number | null }>, key: string) => cards.find((c) => c.key === key);

// Customers = everyone except admins.
const CUST = `u.is_admin = false`;

async function main() {
  await login();
  const ranges = ["all", "30d", "7d"];
  for (const range of ranges) {
    const o = await api(`/api/admin/cc/overview?range=${range}`);
    const from = new Date(o.range.from);
    const to = new Date(o.range.to);
    const prevFrom = new Date(o.range.prevFrom);
    const between = `created_at >= $1 and created_at < $2`;
    const tag = `[${range}]`;

    check(`${tag} signups`, card(o.cards, "signups")?.value, await one(`select count(*) from users u where ${CUST} and u.${between}`, [from, to]));
    check(`${tag} signups prev`, card(o.cards, "signups")?.prev, await one(`select count(*) from users u where ${CUST} and u.${between}`, [prevFrom, from]));
    check(
      `${tag} app bookings`,
      card(o.cards, "bookings")?.value,
      await one(`select count(*) from bookings where source <> 'walk-in' and ${between}`, [from, to]),
    );
    check(
      `${tag} AI setups`,
      card(o.cards, "recommendations")?.value,
      await one(`select count(*) from recommendation_runs r left join users u on u.id = r.user_id where (u.id is null or u.is_admin = false) and r.${between}`, [from, to]),
    );
    check(`${tag} rackets saved`, card(o.cards, "rackets")?.value, await one(`select count(*) from saved_rackets where ${between}`, [from, to]));
    check(`${tag} stringer searches`, card(o.cards, "searches")?.value, await one(`select count(*) from activity_events where kind = 'stringer_search' and ${between}`, [from, to]));
    check(
      `${tag} new businesses`,
      card(o.cards, "business")?.value,
      await one(
        `select count(*) from users u where ${CUST} and u.${between} and (exists (select 1 from shops s where s.owner_user_id = u.id) or exists (select 1 from brands b where b.owner_user_id = u.id))`,
        [from, to],
      ),
    );
    // Active accounts: any dated action by a non-admin in range (same definition as the API, in SQL).
    check(
      `${tag} active accounts`,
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
        [from, to],
      ),
    );
  }

  const o = await api(`/api/admin/cc/overview?range=all`);
  check("accounts total", o.live.totalCustomers, await one(`select count(*) from users u where ${CUST}`));
  check("open bookings", o.live.bookingsOpen, await one(`select count(*) from bookings where status in ('requested','accepted','in_progress','ready')`));
  for (const t of o.byType as Array<{ type: string; total: number }>) {
    const sql =
      t.type === "stringer"
        ? `select count(*) from users u where ${CUST} and exists (select 1 from shops s where s.owner_user_id = u.id)`
        : t.type === "player"
          ? `select count(*) from users u where ${CUST} and not exists (select 1 from shops s where s.owner_user_id = u.id) and not exists (select 1 from brands b where b.owner_user_id = u.id)`
          : `select count(*) from users u where ${CUST} and not exists (select 1 from shops s where s.owner_user_id = u.id) and exists (select 1 from brands b where b.owner_user_id = u.id and b.kind = '${t.type === "retailer" ? "retailer" : t.type === "racket_brand" ? "racket" : "string"}')`;
    check(`accounts: ${t.type}`, t.total, await one(sql));
  }

  // MRR now: latest plan event per subject (seeded/live events), at list price.
  check(
    "MRR from plan log (latest event per subject)",
    card(o.cards, "mrr")?.value,
    await one(
      `select coalesce(sum(mrr_cents),0) from (
         select distinct on (subject_type, subject_id) mrr_cents from plan_events
         where created_at <= now() order by subject_type, subject_id, created_at desc, id desc
       ) x`,
    ) +
      // Paid plans with no plan log yet count at list price (the API's "baseline" rule).
      (await one(
        `select coalesce(sum(case when s.plan='pro' then 3900 else 0 end),0) from shops s where s.plan <> 'free' and not exists (select 1 from plan_events e where e.subject_type='shop' and e.subject_id=s.id)`,
      )) +
      (await one(
        `select coalesce(sum(case b.plan when 'insights' then 49000 when 'partner' then 199000 else 0 end),0) from brands b where b.plan <> 'free' and not exists (select 1 from plan_events e where e.subject_type='brand' and e.subject_id=b.id)`,
      )) +
      (await one(
        `select coalesce(sum(case u.tier when 'pro' then 699 when 'club' then 1299 else 0 end),0) from users u where ${CUST} and u.tier <> 'free' and u.stripe_subscription_id is not null and not exists (select 1 from plan_events e where e.subject_type='user' and e.subject_id=u.id)`,
      )),
  );

  await extraChecks();

  const bad = results.filter((r) => !r.ok);
  const w = Math.max(...results.map((r) => r.check.length));
  for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.check.padEnd(w)}  api=${String(r.api).padStart(9)}  sql=${String(r.sql).padStart(9)}`);
  console.log(`\n${results.length - bad.length}/${results.length} checks match.`);
  await pool.end();
  process.exit(bad.length ? 1 : 0);
}

/** Section-specific checks (customers, markets, revenue, engagement, email, investors). */
async function extraChecks() {
  // Filled in per section below.
  const sections: Array<() => Promise<void>> = (globalThis as any).__ccChecks ?? [];
  for (const s of sections) await s();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});

export { api, check, one, CUST };
