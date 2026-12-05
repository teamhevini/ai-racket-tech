import type { Request, Router } from "express";
import { desc, eq, inArray } from "drizzle-orm";
import { activityEvents, bookings, recommendationRuns, savedRackets, shops, stringJobs } from "@shared/schema";
import { asyncHandler } from "../auth";
import { db } from "../db";
import { planLabel } from "../plan-events";
import {
  ACCOUNT_TYPE_LABEL,
  activityTimes,
  inRange,
  loadFacts,
  series,
  type AccountType,
  type Facts,
  type FactUser,
} from "./facts";
import { metric, rangeOf, rangePayload, toCsv } from "./http";
import type { ResolvedRange } from "@shared/admin-range";
import { NO_SOURCE } from "@shared/signup-source";

/**
 * Customers: every signup, filterable and exportable, plus a per-account detail page
 * with a merged activity timeline.
 *
 * Every row is built field by field from the facts snapshot (which never reads password
 * hashes or Stripe ids), so nothing sensitive can reach the response or the CSV.
 */

const TYPES = Object.keys(ACCOUNT_TYPE_LABEL) as AccountType[];
const SORTS = ["newest", "oldest", "active", "name"] as const;
type Sort = (typeof SORTS)[number];

interface Derived {
  lastActive: Map<number, Date>;
  runs: Map<number, number>;
  rackets: Map<number, number>;
  bookingsMade: Map<number, number>;
  bookingsReceived: Map<number, number>;
  shopById: Map<number, Facts["shops"][number]>;
  brandById: Map<number, Facts["brands"][number]>;
  /** Saved a racket with reminders on, and reminder emails are on for the account. */
  activated: Set<number>;
}

const bump = (m: Map<number, number>, k: number | null | undefined) => {
  if (k != null) m.set(k, (m.get(k) ?? 0) + 1);
};

function derive(f: Facts): Derived {
  const lastActive = new Map<number, Date>();
  const seen = (id: number, at: Date) => {
    const prev = lastActive.get(id);
    if (!prev || at > prev) lastActive.set(id, at);
  };
  for (const t of activityTimes(f)) seen(t.userId, t.at);
  // activityTimes leaves admins out; give them their own last-seen so ?admins=1 rows aren't blank.
  for (const u of f.users) if (u.isAdmin) seen(u.id, u.lastSeenAt ?? u.createdAt);

  const runs = new Map<number, number>();
  for (const r of f.runs) bump(runs, r.userId);
  const rackets = new Map<number, number>();
  for (const r of f.rackets) bump(rackets, r.userId);
  const bookingsMade = new Map<number, number>();
  const bookingsReceived = new Map<number, number>();
  const shopOwner = new Map(f.shops.map((s) => [s.id, s.ownerUserId]));
  for (const b of f.bookings) {
    bump(bookingsMade, b.playerUserId);
    bump(bookingsReceived, shopOwner.get(b.shopId));
  }
  const activated = new Set<number>();
  for (const r of f.rackets) {
    const u = f.userById.get(r.userId);
    if (r.reminderEnabled && u?.reminderEnabled && !u.unsubscribedAt) activated.add(r.userId);
  }
  return {
    activated,
    lastActive,
    runs,
    rackets,
    bookingsMade,
    bookingsReceived,
    shopById: new Map(f.shops.map((s) => [s.id, s])),
    brandById: new Map(f.brands.map((b) => [b.id, b])),
  };
}

const planKey = (u: FactUser) => `${u.planSubject}:${u.plan}`;

/** Parse list filters from the query string. Unknown values are ignored, never echoed into SQL. */
function filtersOf(req: Request) {
  const q = req.query as Record<string, string | undefined>;
  const type = q.type && (q.type === "business" || (TYPES as string[]).includes(q.type)) ? q.type : null;
  const sort: Sort = (SORTS as readonly string[]).includes(q.sort ?? "") ? (q.sort as Sort) : "newest";
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(Number(q.pageSize) || 50)));
  return {
    q: (q.q ?? "").trim().toLowerCase().slice(0, 100),
    type,
    plan: (q.plan ?? "").trim().slice(0, 40) || null,
    // "none" = accounts with no recorded source. Compared as a plain string, never used in SQL.
    source: (q.source ?? "").trim().toLowerCase().slice(0, 80) || null,
    inRangeOnly: q.inRange === "1" || q.inRange === "true",
    admins: q.admins === "1" || q.admins === "true",
    sort,
    page,
    pageSize,
  };
}
type Filters = ReturnType<typeof filtersOf>;

function businessName(u: FactUser, d: Derived): string | null {
  if (u.shopId) return d.shopById.get(u.shopId)?.name ?? null;
  if (u.brandId) return d.brandById.get(u.brandId)?.name ?? null;
  return null;
}

function matches(u: FactUser, fl: Filters, range: ResolvedRange, d: Derived): boolean {
  if (fl.type === "business" ? u.accountType === "player" : fl.type && u.accountType !== fl.type) return false;
  if (fl.plan) {
    if (fl.plan === "free" ? u.plan !== "free" : fl.plan === "paid" ? u.plan === "free" : fl.plan.includes(":") ? planKey(u) !== fl.plan : u.plan !== fl.plan)
      return false;
  }
  if (fl.source && (fl.source === "none" ? !!u.signupSource : u.signupSource !== fl.source)) return false;
  if (fl.inRangeOnly && !inRange(u.createdAt, range.from, range.to)) return false;
  if (fl.q) {
    const hay = [u.name, u.email, u.homeCity, u.homeState, u.homeZip, businessName(u, d)].filter(Boolean).join(" ").toLowerCase();
    if (!hay.includes(fl.q)) return false;
  }
  return true;
}

function filtered(f: Facts, fl: Filters, range: ResolvedRange, d: Derived): FactUser[] {
  const pool = fl.admins ? f.users : f.customers;
  const rows = pool.filter((u) => matches(u, fl, range, d));
  const t = (u: FactUser) => u.createdAt.getTime();
  const la = (u: FactUser) => (d.lastActive.get(u.id) ?? u.createdAt).getTime();
  const cmp: Record<Sort, (a: FactUser, b: FactUser) => number> = {
    newest: (a, b) => t(b) - t(a) || b.id - a.id,
    oldest: (a, b) => t(a) - t(b) || a.id - b.id,
    active: (a, b) => la(b) - la(a) || b.id - a.id,
    name: (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id - b.id,
  };
  return rows.sort(cmp[fl.sort]);
}

/** One list row. Explicit whitelist: never spread a user object. */
function rowOf(u: FactUser, d: Derived) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    accountType: u.accountType,
    typeLabel: ACCOUNT_TYPE_LABEL[u.accountType],
    plan: u.plan,
    planKey: planKey(u),
    planLabel: u.planLabel,
    paid: u.plan !== "free",
    businessName: businessName(u, d),
    homeCity: u.homeCity,
    homeState: u.homeState,
    homeZip: u.homeZip,
    locationSource: u.locationSource,
    signupSource: u.signupSource,
    signupMedium: u.signupMedium,
    signupCampaign: u.signupCampaign,
    activated: d.activated.has(u.id),
    createdAt: u.createdAt.toISOString(),
    lastActiveAt: (d.lastActive.get(u.id) ?? null)?.toISOString() ?? null,
    counts: {
      recommendations: d.runs.get(u.id) ?? 0,
      rackets: d.rackets.get(u.id) ?? 0,
      bookingsMade: d.bookingsMade.get(u.id) ?? 0,
      bookingsReceived: d.bookingsReceived.get(u.id) ?? 0,
    },
    emailMarketing: u.emailMarketing,
    unsubscribed: !!u.unsubscribedAt,
    hasPassword: u.hasPassword,
    demo: u.demo,
    isAdmin: u.isAdmin,
  };
}

interface SourceRow {
  key: string;
  /** utm_source, or null for "(direct / unknown)". */
  source: string | null;
  medium: string | null;
  campaign: string | null;
  label: string;
  inRange: number;
  activatedInRange: number;
  total: number;
  activatedTotal: number;
}

/**
 * Signups and activations grouped by first-touch source (or by source / medium / campaign).
 * "In range" counts accounts created in the range; "activated" is their state now.
 */
export function sourceTable(pool: FactUser[], d: Pick<Derived, "activated">, from: Date, to: Date, by: "source" | "campaign"): SourceRow[] {
  const m = new Map<string, SourceRow>();
  for (const u of pool) {
    const source = u.signupSource;
    const medium = by === "campaign" ? u.signupMedium : null;
    const campaign = by === "campaign" ? u.signupCampaign : null;
    const key = by === "campaign" ? [source ?? "", medium ?? "", campaign ?? ""].join("|") : source ?? "";
    const label =
      by === "campaign"
        ? source || medium || campaign
          ? [source ?? "?", medium ?? "?", campaign ?? "?"].join(" / ")
          : NO_SOURCE
        : source ?? NO_SOURCE;
    const row = m.get(key) ?? { key: key || "none", source, medium, campaign, label, inRange: 0, activatedInRange: 0, total: 0, activatedTotal: 0 };
    const act = d.activated.has(u.id);
    const inR = inRange(u.createdAt, from, to);
    row.total++;
    if (act) row.activatedTotal++;
    if (inR) row.inRange++;
    if (inR && act) row.activatedInRange++;
    m.set(key, row);
  }
  return [...m.values()].sort((a, b) => b.inRange - a.inRange || b.total - a.total || a.label.localeCompare(b.label));
}

export function registerCustomers(r: Router) {
  r.get(
    "/api/admin/cc/customers",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      const range = rangeOf(req, f);
      const { from, to, prevFrom, prevTo, bucket } = range;
      const fl = filtersOf(req);
      const d = derive(f);
      const pool = fl.admins ? f.users : f.customers;
      const at = (u: FactUser) => u.createdAt;
      const newIn = (rows: FactUser[], a: Date, b: Date) => rows.filter((u) => inRange(u.createdAt, a, b)).length;

      const all = metric({
        key: "all",
        label: "All signups",
        value: newIn(pool, from, to),
        prev: newIn(pool, prevFrom, prevTo),
        format: "int",
        spark: series(pool, at, from, to, bucket),
        hint: `${pool.length} accounts all time`,
      });
      const types = TYPES.map((type) => {
        const rows = pool.filter((u) => u.accountType === type);
        return {
          type,
          label: ACCOUNT_TYPE_LABEL[type],
          total: rows.length,
          inRange: newIn(rows, from, to),
          metric: metric({
            key: type,
            label: ACCOUNT_TYPE_LABEL[type],
            value: newIn(rows, from, to),
            prev: newIn(rows, prevFrom, prevTo),
            format: "int",
            spark: series(rows, at, from, to, bucket),
            hint: `${rows.length} all time`,
          }),
        };
      });

      const planMap = new Map<string, { key: string; plan: string; subject: string; label: string; total: number; paid: boolean }>();
      for (const u of pool) {
        const k = planKey(u);
        const p = planMap.get(k) ?? { key: k, plan: u.plan, subject: u.planSubject, label: u.planLabel, total: 0, paid: u.plan !== "free" };
        p.total++;
        planMap.set(k, p);
      }
      const plans = [...planMap.values()].sort((a, b) => b.total - a.total);
      const paidTotal = pool.filter((u) => u.plan !== "free").length;

      // Signups per bucket, one key per account type, for a stacked chart.
      const perType = TYPES.map((t) => series(pool.filter((u) => u.accountType === t), at, from, to, bucket));
      const signupsByType = perType[0].map((p, i) => {
        const row: Record<string, number | string> = { t: p.t };
        TYPES.forEach((t, j) => (row[t] = perType[j][i].v));
        return row;
      });

      const bySource = sourceTable(pool, d, from, to, "source");
      const byCampaign = sourceTable(pool, d, from, to, "campaign");

      const rows = filtered(f, fl, range, d);
      const pages = Math.max(1, Math.ceil(rows.length / fl.pageSize));
      const page = Math.min(fl.page, pages);
      const slice = rows.slice((page - 1) * fl.pageSize, page * fl.pageSize);

      res.json({
        range: rangePayload(range),
        totals: {
          all: pool.length,
          inRange: all.value,
          paid: paidTotal,
          withPassword: pool.filter((u) => u.hasPassword).length,
          marketingOptIn: pool.filter((u) => u.emailMarketing && !u.unsubscribedAt).length,
          withLocation: pool.filter((u) => u.homeCity).length,
          withSource: pool.filter((u) => u.signupSource || u.signupMedium || u.signupCampaign).length,
          activated: pool.filter((u) => d.activated.has(u.id)).length,
        },
        all,
        types,
        plans,
        signupsByType,
        bySource,
        byCampaign,
        filters: { q: fl.q, type: fl.type, plan: fl.plan, source: fl.source, inRange: fl.inRangeOnly, admins: fl.admins, sort: fl.sort },
        page,
        pageSize: fl.pageSize,
        pages,
        matched: rows.length,
        rows: slice.map((u) => rowOf(u, d)),
      });
    }),
  );

  r.get(
    "/api/admin/cc/customers.csv",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      const range = rangeOf(req, f);
      const fl = filtersOf(req);
      const d = derive(f);
      const rows = filtered(f, fl, range, d).map((u) => rowOf(u, d));
      const csv = toCsv([
        [
          "id",
          "name",
          "email",
          "account_type",
          "plan",
          "business",
          "home_city",
          "home_state",
          "home_zip",
          "location_source",
          "signup_source",
          "signup_medium",
          "signup_campaign",
          "activated",
          "signed_up",
          "last_active",
          "recommendations",
          "rackets",
          "bookings_made",
          "bookings_received",
          "email_marketing",
          "unsubscribed",
          "has_password",
          "demo",
        ],
        ...rows.map((x) => [
          x.id,
          x.name,
          x.email,
          x.typeLabel,
          x.planLabel,
          x.businessName,
          x.homeCity,
          x.homeState,
          x.homeZip,
          x.locationSource,
          x.signupSource,
          x.signupMedium,
          x.signupCampaign,
          x.activated ? "yes" : "no",
          x.createdAt,
          x.lastActiveAt,
          x.counts.recommendations,
          x.counts.rackets,
          x.counts.bookingsMade,
          x.counts.bookingsReceived,
          x.emailMarketing ? "yes" : "no",
          x.unsubscribed ? "yes" : "no",
          x.hasPassword ? "yes" : "no",
          x.demo ? "yes" : "no",
        ]),
      ]);
      const day = new Date().toISOString().slice(0, 10);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="10is-customers-${day}.csv"`);
      res.send(csv);
    }),
  );

  r.get(
    "/api/admin/cc/customers/:id",
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const f = await loadFacts();
      const u = Number.isInteger(id) && id > 0 ? f.userById.get(id) : undefined;
      if (!u) {
        res.status(404).json({ message: "No account with that id." });
        return;
      }
      const d = derive(f);
      const shop = u.shopId ? d.shopById.get(u.shopId) ?? null : null;
      const brand = u.brandId ? d.brandById.get(u.brandId) ?? null : null;

      // Only the columns the timeline titles need.
      const [runRows, racketRows, jobRows, madeRows, receivedRows, actRows] = await Promise.all([
        db
          .select({ id: recommendationRuns.id, at: recommendationRuns.createdAt, racketLabel: recommendationRuns.racketLabel, confidence: recommendationRuns.confidence })
          .from(recommendationRuns)
          .where(eq(recommendationRuns.userId, u.id))
          .orderBy(desc(recommendationRuns.createdAt))
          .limit(300),
        db
          .select({ id: savedRackets.id, at: savedRackets.createdAt, nickname: savedRackets.nickname, brand: savedRackets.brand, model: savedRackets.model })
          .from(savedRackets)
          .where(eq(savedRackets.userId, u.id)),
        db
          .select({ id: stringJobs.id, at: stringJobs.createdAt, strungAt: stringJobs.strungAt, mains: stringJobs.mains, crosses: stringJobs.crosses, racketId: stringJobs.savedRacketId })
          .from(stringJobs)
          .where(eq(stringJobs.userId, u.id))
          .orderBy(desc(stringJobs.createdAt))
          .limit(300),
        db
          .select({ id: bookings.id, at: bookings.createdAt, shopName: shops.name, status: bookings.status, racketLabel: bookings.racketLabel, source: bookings.source })
          .from(bookings)
          .leftJoin(shops, eq(shops.id, bookings.shopId))
          .where(eq(bookings.playerUserId, u.id))
          .orderBy(desc(bookings.createdAt))
          .limit(300),
        shop
          ? db
              .select({ id: bookings.id, at: bookings.createdAt, status: bookings.status, racketLabel: bookings.racketLabel, source: bookings.source })
              .from(bookings)
              .where(eq(bookings.shopId, shop.id))
              .orderBy(desc(bookings.createdAt))
              .limit(300)
          : Promise.resolve([]),
        db
          .select({ id: activityEvents.id, at: activityEvents.createdAt, kind: activityEvents.kind, city: activityEvents.city, state: activityEvents.state, zip: activityEvents.zip })
          .from(activityEvents)
          .where(eq(activityEvents.userId, u.id))
          .orderBy(desc(activityEvents.createdAt))
          .limit(300),
      ]);
      const racketName = new Map(racketRows.map((x) => [x.id, x.nickname]));
      // Jobs can point at rackets the user later deleted; look those up only if needed.
      const missing = [...new Set(jobRows.map((j) => j.racketId).filter((rid) => !racketName.has(rid)))];
      if (missing.length) {
        for (const x of await db.select({ id: savedRackets.id, nickname: savedRackets.nickname }).from(savedRackets).where(inArray(savedRackets.id, missing))) racketName.set(x.id, x.nickname);
      }

      type Item = { at: string; kind: string; title: string; detail?: string };
      const items: Array<Item & { t: number }> = [];
      const add = (at: Date | string | null, kind: string, title: string, detail?: string | null) => {
        if (!at) return;
        const dt = new Date(at);
        items.push({ t: dt.getTime(), at: dt.toISOString(), kind, title, ...(detail ? { detail } : {}) });
      };
      const place = (x: { city: string | null; state: string | null; zip?: string | null }) => [x.city, x.state].filter(Boolean).join(", ") + (x.zip ? ` ${x.zip}` : "");
      const status = (s: string) => s.replace(/_/g, " ");

      const via = [u.signupSource, u.signupMedium, u.signupCampaign].some(Boolean) ? `via ${[u.signupSource ?? "?", u.signupMedium ?? "?", u.signupCampaign ?? "?"].join(" / ")}` : null;
      add(u.createdAt, "signup", `Signed up as ${ACCOUNT_TYPE_LABEL[u.accountType].toLowerCase()}`, [u.demo ? "Demo account" : null, via].filter(Boolean).join(" · "));
      for (const x of runRows) add(x.at, "recommendation", "Got an AI string setup", [x.racketLabel, x.confidence && `${x.confidence} confidence`].filter(Boolean).join(" · "));
      for (const x of racketRows) add(x.at, "racket", `Saved racket “${x.nickname}”`, [x.brand, x.model].filter(Boolean).join(" "));
      for (const x of jobRows)
        add(x.at, "string_job", `Logged a string job${racketName.get(x.racketId) ? ` on “${racketName.get(x.racketId)}”` : ""}`, [x.mains, x.crosses && x.crosses !== x.mains ? `/ ${x.crosses}` : null].filter(Boolean).join(" "));
      for (const x of madeRows) add(x.at, "booking", `Booked ${x.shopName ?? "a stringer"}`, [x.racketLabel, status(x.status), x.source !== "app" ? `via ${x.source}` : null].filter(Boolean).join(" · "));
      for (const x of receivedRows)
        add(x.at, "booking_received", x.source === "walk-in" ? "Added a walk-in job" : "Received a booking", [x.racketLabel, status(x.status)].filter(Boolean).join(" · "));

      const ACT: Record<string, string> = {
        login: "Signed in",
        stringer_search: "Searched for stringers",
        location_set: "Set home area",
        password_reset_requested: "Asked for a password reset",
        password_reset: "Reset password",
        unsubscribe: "Unsubscribed",
        resubscribe: "Resubscribed",
        admin_shop_update: "Changed a shop's listing (admin)",
      };
      for (const x of actRows) {
        // Signup and plan changes come from their own sources below/above.
        if (x.kind === "signup" || x.kind === "plan_change") continue;
        const where = place(x);
        add(x.at, x.kind, ACT[x.kind] ?? x.kind.replace(/_/g, " "), where ? (x.kind === "stringer_search" ? `in ${where}` : where) : null);
      }

      const subjects = new Set([`user:${u.id}`, ...(shop ? [`shop:${shop.id}`] : []), ...(brand ? [`brand:${brand.id}`] : [])]);
      const planEvents = f.planEvents
        .filter((e) => subjects.has(`${e.subjectType}:${e.subjectId}`))
        .sort((a, b) => b.at.getTime() - a.at.getTime() || b.id - a.id);
      const planHistory = planEvents.map((e) => {
        const fromRank = e.fromPlan === "free" ? 0 : 1;
        const toRank = e.toPlan === "free" ? 0 : 1;
        const kind = e.source === "baseline" ? "start" : toRank > fromRank ? "upgrade" : toRank < fromRank ? "cancel" : "change";
        return {
          at: e.at.toISOString(),
          subject: e.subjectType,
          from: e.fromPlan,
          fromLabel: planLabel(e.subjectType, e.fromPlan),
          to: e.toPlan,
          toLabel: planLabel(e.subjectType, e.toPlan),
          mrrCents: e.mrrCents,
          interval: e.interval,
          source: e.source,
          kind,
        };
      });
      for (const p of planHistory) {
        const title =
          p.kind === "start"
            ? `On ${p.toLabel}`
            : p.kind === "upgrade"
              ? `Upgraded to ${p.toLabel}`
              : p.kind === "cancel"
                ? `Cancelled ${p.fromLabel}`
                : `Changed plan to ${p.toLabel}`;
        add(p.at, p.kind === "cancel" ? "plan_cancel" : p.kind === "upgrade" || p.kind === "start" ? "plan_upgrade" : "plan_change", title, `${p.fromLabel} → ${p.toLabel}${p.mrrCents ? ` · $${(p.mrrCents / 100).toFixed(0)}/mo` : ""}`);
      }

      const email = u.email.toLowerCase();
      for (const e of f.emailEvents) {
        if (e.userId !== u.id && !(e.userId == null && e.email.toLowerCase() === email)) continue;
        const what = e.kind === "sent" ? `Email sent · ${e.category}` : e.kind === "unsubscribe" ? `Unsubscribed from ${e.category} email` : e.kind === "resubscribe" ? `Resubscribed to ${e.category} email` : `Email ${e.kind}`;
        add(e.at, e.kind === "sent" ? "email_sent" : e.kind === "unsubscribe" ? "email_unsubscribe" : "email", what, e.source);
      }

      items.sort((a, b) => b.t - a.t);
      const timeline = items.slice(0, 300).map(({ t: _t, ...x }) => x);

      res.json({
        profile: {
          ...rowOf(u, d),
          tier: u.tier,
          tierLabel: planLabel("user", u.tier),
          reminderEnabled: u.reminderEnabled,
          unsubscribedAt: u.unsubscribedAt?.toISOString() ?? null,
          lastSeenAt: u.lastSeenAt?.toISOString() ?? null,
          mrrCents: planEvents.length ? [...subjects].reduce((sum, k) => sum + (planEvents.find((e) => `${e.subjectType}:${e.subjectId}` === k)?.mrrCents ?? 0), 0) : 0,
        },
        shop: shop
          ? {
              id: shop.id,
              name: shop.name,
              slug: shop.slug,
              plan: shop.plan,
              planLabel: planLabel("shop", shop.plan),
              city: shop.city,
              state: shop.state,
              zip: shop.zip,
              bookings: d.bookingsReceived.get(u.id) ?? 0,
              acceptingBookings: shop.acceptingBookings,
              demo: shop.demo,
              createdAt: shop.createdAt.toISOString(),
            }
          : null,
        brand: brand
          ? {
              id: brand.id,
              name: brand.name,
              kind: brand.kind,
              plan: brand.plan,
              planLabel: planLabel("brand", brand.plan),
              claimed: brand.claimed,
              demo: brand.demo,
              createdAt: brand.createdAt.toISOString(),
            }
          : null,
        usage: {
          recommendations: d.runs.get(u.id) ?? 0,
          rackets: d.rackets.get(u.id) ?? 0,
          stringJobs: f.jobs.filter((j) => j.userId === u.id).length,
          bookingsMade: d.bookingsMade.get(u.id) ?? 0,
          bookingsReceived: d.bookingsReceived.get(u.id) ?? 0,
          searches: f.activity.filter((a) => a.userId === u.id && a.kind === "stringer_search").length,
          logins: f.activity.filter((a) => a.userId === u.id && a.kind === "login").length,
          emailsSent: f.emailEvents.filter((e) => e.userId === u.id && e.kind === "sent").length,
        },
        planHistory: planHistory.map(({ subject, from, fromLabel, to, toLabel, mrrCents, interval, kind, at }) => ({ at, subject, from, fromLabel, to, toLabel, mrrCents, interval, kind })),
        timeline,
        timelineTruncated: items.length > 300,
      });
    }),
  );
}
