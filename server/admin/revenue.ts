import type { Router } from "express";
import { LIFETIME } from "@shared/tiers";
import { bucketsBetween, isoDay, nextBucket } from "@shared/admin-range";
import { asyncHandler } from "../auth";
import { planLabel, type PlanSubject } from "../plan-events";
import { ACCOUNT_TYPE_LABEL, inRange, loadFacts, plansAt, type AccountType, type Facts, type FactPlanEvent } from "./facts";
import { metric, rangeOf, rangePayload } from "./http";
import { loadStripeRevenue, type StripeRevenue } from "./stripe-revenue";

/**
 * Revenue: MRR, ARR, ARPA, churn, movements and a Stripe reconciliation.
 *
 * Every number here is replayed from the in-app plan log (facts.planEvents, which
 * includes virtual "baseline" events for plans that predate the log), so history,
 * movements and the headline agree with each other and with Home. When Stripe is
 * configured its live MRR is fetched and compared subject by subject.
 * Lifetime (one-off) Pro players carry no MRR; they show up as one-time revenue.
 */

const keyOf = (e: { subjectType: string; subjectId: number }) => `${e.subjectType}:${e.subjectId}`;

export interface Movements {
  start: number;
  new: number;
  expansion: number;
  reactivation: number;
  contraction: number;
  churn: number;
  end: number;
}

/** The earliest moment each subject first had positive MRR (to tell new from reactivation). */
export function firstPaidAt(f: Facts): Map<string, Date> {
  const out = new Map<string, Date>();
  for (const e of f.planEvents) {
    if (e.mrrCents <= 0) continue;
    const k = keyOf(e);
    const prev = out.get(k);
    if (!prev || e.at < prev) out.set(k, e.at);
  }
  return out;
}

/**
 * Stripe's MRR roll-forward between two instants, subject by subject:
 * start + new + reactivation + expansion − contraction − churn = end.
 * Each subject's change is classified once by comparing its MRR at both ends,
 * so the identity holds exactly.
 */
export function movementsBetween(f: Facts, a: Date, b: Date, firstPaid = firstPaidAt(f)): Movements {
  const s = plansAt(f, a);
  const e = plansAt(f, b);
  const m: Movements = { start: 0, new: 0, expansion: 0, reactivation: 0, contraction: 0, churn: 0, end: 0 };
  for (const k of new Set([...s.keys(), ...e.keys()])) {
    const m0 = s.get(k)?.mrrCents ?? 0;
    const m1 = e.get(k)?.mrrCents ?? 0;
    m.start += m0;
    m.end += m1;
    if (m0 === 0 && m1 > 0) {
      const first = firstPaid.get(k);
      if (first && first < a) m.reactivation += m1;
      else m.new += m1;
    } else if (m0 > 0 && m1 === 0) m.churn += m0;
    else if (m1 > m0) m.expansion += m1 - m0;
    else if (m1 < m0) m.contraction += m0 - m1;
  }
  return m;
}

export const rollsForward = (m: Movements) => m.start + m.new + m.reactivation + m.expansion - m.contraction - m.churn === m.end;

/**
 * Subscriber churn: churned / (active at start + new), as Stripe defines it.
 * "New" is anyone who started paying inside the range, so a subscriber who
 * joined and left within it counts in both.
 */
export function subscriberChurn(f: Facts, a: Date, b: Date) {
  const s = plansAt(f, a);
  const e = plansAt(f, b);
  const startedInside = new Set<string>();
  for (const ev of f.planEvents) if (ev.mrrCents > 0 && ev.at > a && ev.at <= b) startedInside.add(keyOf(ev));
  let activeStart = 0;
  let added = 0;
  let churned = 0;
  for (const k of new Set([...s.keys(), ...e.keys(), ...startedInside])) {
    const p0 = (s.get(k)?.mrrCents ?? 0) > 0;
    const p1 = (e.get(k)?.mrrCents ?? 0) > 0;
    const joined = !p0 && startedInside.has(k);
    if (p0) activeStart++;
    if (joined) added++;
    if ((p0 || joined) && !p1) churned++;
  }
  const base = activeStart + added;
  return { activeStart, added, churned, rate: base ? (churned / base) * 100 : 0 };
}

/** Who a plan subject is, for lists. Never includes payment identifiers. */
export function who(f: Facts, type: PlanSubject, id: number): { name: string; accountType: string; customerId: number | null } {
  if (type === "shop") {
    const s = f.shops.find((x) => x.id === id);
    return { name: s?.name ?? "Deleted shop", accountType: ACCOUNT_TYPE_LABEL.stringer, customerId: s?.ownerUserId ?? null };
  }
  if (type === "brand") {
    const b = f.brands.find((x) => x.id === id);
    const t: AccountType = b?.kind === "retailer" ? "retailer" : b?.kind === "racket" ? "racket_brand" : "string_brand";
    return { name: b?.name ?? "Deleted brand", accountType: ACCOUNT_TYPE_LABEL[t], customerId: b?.ownerUserId ?? null };
  }
  const u = f.userById.get(id);
  return { name: u?.name ?? "Deleted account", accountType: ACCOUNT_TYPE_LABEL.player, customerId: u ? u.id : null };
}

const RANK: Record<string, number> = { free: 0, pro: 1, insights: 1, club: 2, partner: 2 };

/** Plan changes in [a, b], each with its MRR delta, classified upgrade / downgrade / cancellation. */
export function planChanges(f: Facts, a: Date, b: Date) {
  const sorted = [...f.planEvents].sort((x, y) => x.at.getTime() - y.at.getTime() || x.id - y.id);
  const last = new Map<string, number>();
  const out: Array<{ e: FactPlanEvent; delta: number; kind: "upgrade" | "downgrade" | "cancellation" }> = [];
  for (const e of sorted) {
    const k = keyOf(e);
    const before = last.get(k) ?? 0;
    last.set(k, e.mrrCents);
    if (e.at < a || e.at > b) continue;
    const delta = e.mrrCents - before;
    // A log correction (same plan, same money) isn't something a customer did. Lifetime purchases still show.
    if (e.fromPlan === e.toPlan && delta === 0 && e.interval !== "lifetime") continue;
    const r0 = RANK[e.fromPlan] ?? 0;
    const r1 = RANK[e.toPlan] ?? 0;
    const kind = e.toPlan === "free" && e.fromPlan !== "free" ? "cancellation" : r1 > r0 || (r1 === r0 && delta >= 0) ? "upgrade" : "downgrade";
    out.push({ e, delta, kind });
  }
  return out;
}

const PLAN_ORDER: Array<{ key: string; subject: PlanSubject; plan: string }> = [
  { key: "user:pro", subject: "user", plan: "pro" },
  { key: "user:club", subject: "user", plan: "club" },
  { key: "shop:pro", subject: "shop", plan: "pro" },
  { key: "brand:insights", subject: "brand", plan: "insights" },
  { key: "brand:partner", subject: "brand", plan: "partner" },
];
const SUBJECT_LABEL: Record<PlanSubject, string> = { user: "Players", shop: "Shops", brand: "Brands" };

function reconcile(f: Facts, stripe: StripeRevenue | null, at: Date) {
  if (!stripe) return { status: "off" as const, logMrrCents: 0, stripeMrrCents: null, logActive: 0, stripeActive: null, mismatches: [], seedExcluded: 0 };
  const log = plansAt(f, at);
  const logPaying = new Map<string, FactPlanEvent>();
  let seedExcluded = 0;
  for (const [k, e] of log) {
    if (e.mrrCents <= 0) continue;
    // Demo rows written by the preview seed have no Stripe subscription by design.
    if (e.source === "seed") {
      seedExcluded++;
      continue;
    }
    logPaying.set(k, e);
  }
  const logMrrCents = [...logPaying.values()].reduce((a, e) => a + e.mrrCents, 0);
  if (!stripe.available) return { status: "error" as const, error: stripe.error, logMrrCents, stripeMrrCents: null, logActive: logPaying.size, stripeActive: null, mismatches: [], seedExcluded };

  const stripeBy = new Map(stripe.subjects.filter((s) => s.key).map((s) => [s.key!, s]));
  const mismatches: Array<{ name: string; accountType: string; logPlan: string; logMrrCents: number; stripePlan: string; stripeMrrCents: number; issue: string }> = [];
  for (const k of new Set([...logPaying.keys(), ...stripeBy.keys()])) {
    const l = logPaying.get(k);
    const s = stripeBy.get(k);
    const [type, idStr] = k.split(":") as [PlanSubject, string];
    const lm = l?.mrrCents ?? 0;
    const sm = s?.mrrCents ?? 0;
    const lp = l?.toPlan ?? "free";
    const sp = s?.plan ?? "free";
    let issue: string | null = null;
    if (!s) issue = "No active Stripe subscription";
    else if (!l) issue = "Paying in Stripe, not in the plan log";
    else if (lp !== sp) issue = "Different plan";
    else if (Math.abs(lm - sm) > 1) issue = "Different amount (discount or old price?)";
    if (!issue) continue;
    const w = who(f, type, Number(idStr));
    mismatches.push({ name: w.name, accountType: w.accountType, logPlan: planLabel(type, lp), logMrrCents: lm, stripePlan: s ? planLabel(type, sp) : "None", stripeMrrCents: sm, issue });
  }
  for (const s of stripe.subjects.filter((x) => !x.key)) {
    mismatches.push({ name: "Stripe subscription without a 10IS account", accountType: "Unknown", logPlan: "None", logMrrCents: 0, stripePlan: s.plan, stripeMrrCents: s.mrrCents, issue: "No 10IS account in the subscription's metadata" });
  }
  mismatches.sort((a, b) => Math.abs(b.stripeMrrCents - b.logMrrCents) - Math.abs(a.stripeMrrCents - a.logMrrCents));
  return {
    status: mismatches.length ? ("mismatch" as const) : ("ok" as const),
    mode: stripe.mode,
    logMrrCents,
    stripeMrrCents: stripe.mrrCents,
    logActive: logPaying.size,
    stripeActive: stripe.activeCount,
    mismatchCount: mismatches.length,
    mismatches: mismatches.slice(0, 50),
    seedExcluded,
    checkedAt: stripe.fetchedAt,
  };
}

export function registerRevenue(r: Router) {
  r.get(
    "/api/admin/cc/revenue",
    asyncHandler(async (req, res) => {
      const [f, stripe] = await Promise.all([loadFacts(), loadStripeRevenue()]);
      const range = rangeOf(req, f);
      const { from, to, prevFrom, prevTo, bucket } = range;
      const now = new Date();
      const end = new Date(Math.min(to.getTime(), now.getTime()));
      const firstPaid = firstPaidAt(f);

      const snapshot = (at: Date) => {
        let mrr = 0;
        let paying = 0;
        for (const e of plansAt(f, at).values()) {
          if (e.mrrCents > 0) {
            mrr += e.mrrCents;
            paying++;
          }
        }
        return { mrr, paying, arpa: paying ? Math.round(mrr / paying) : 0 };
      };
      const cur = snapshot(end);
      const prev = snapshot(prevTo);

      // Per bucket: MRR at bucket end and the roll-forward inside the bucket.
      const buckets = bucketsBetween(from, to, bucket).filter((b) => b <= end);
      const perBucket = buckets.map((b) => {
        const bEnd = new Date(Math.min(nextBucket(b, bucket).getTime(), end.getTime()));
        const s = snapshot(bEnd);
        const mv = movementsBetween(f, b < from ? from : b, bEnd, firstPaid);
        return { t: isoDay(b), mrr: s.mrr, paying: s.paying, arpa: s.arpa, ...mv, balanced: rollsForward(mv) };
      });
      // Range totals sum the buckets (each bucket's end is the next one's start, so
      // the sum still rolls forward) to catch subscribers who came and went inside the range.
      const sumMoves = (rows: Movements[], fallback: Movements): Movements =>
        rows.length
          ? rows.reduce(
              (acc, m, i) => ({
                start: i === 0 ? m.start : acc.start,
                new: acc.new + m.new,
                expansion: acc.expansion + m.expansion,
                reactivation: acc.reactivation + m.reactivation,
                contraction: acc.contraction + m.contraction,
                churn: acc.churn + m.churn,
                end: m.end,
              }),
              { start: 0, new: 0, expansion: 0, reactivation: 0, contraction: 0, churn: 0, end: 0 },
            )
          : fallback;
      const total = sumMoves(perBucket, movementsBetween(f, from, end, firstPaid));
      const prevBuckets = bucketsBetween(prevFrom, prevTo, bucket).map((b) =>
        movementsBetween(f, b < prevFrom ? prevFrom : b, new Date(Math.min(nextBucket(b, bucket).getTime(), prevTo.getTime())), firstPaid),
      );
      const prevTotal = sumMoves(prevBuckets, movementsBetween(f, prevFrom, prevTo, firstPaid));

      const churnNow = subscriberChurn(f, from, end);
      const churnPrev = subscriberChurn(f, prevFrom, prevTo);

      const lifetimeIn = (a: Date, b: Date) =>
        f.planEvents.filter((e) => e.interval === "lifetime" && e.source !== "baseline" && e.toPlan !== "free" && inRange(e.at, a, b)).length;
      const lifetimeNow = lifetimeIn(from, to);
      const lifetimePrev = lifetimeIn(prevFrom, prevTo);
      const lifetimeSpark = buckets.map((b) => ({ t: isoDay(b), v: lifetimeIn(b, nextBucket(b, bucket)) * LIFETIME.amountCents }));

      const spark = (k: "mrr" | "paying" | "arpa") => perBucket.map((p) => ({ t: p.t, v: p[k] }));
      const cards = [
        metric({ key: "mrr", label: "MRR", value: cur.mrr, prev: prev.mrr, format: "cents", spark: spark("mrr"), hint: "Monthly recurring revenue at list price (annual ÷ 12), from the plan log" }),
        metric({ key: "arr", label: "ARR", value: cur.mrr * 12, prev: prev.mrr * 12, format: "cents", spark: perBucket.map((p) => ({ t: p.t, v: p.mrr * 12 })), hint: "MRR × 12" }),
        metric({ key: "paying", label: "Paying accounts", value: cur.paying, prev: prev.paying, format: "int", spark: spark("paying"), hint: "Players, shops and brands on a recurring paid plan" }),
        metric({ key: "arpa", label: "ARPA", value: cur.arpa, prev: prev.arpa, format: "cents", spark: spark("arpa"), hint: "Average MRR per paying account" }),
        metric({ key: "churn", label: "Subscriber churn", value: churnNow.rate, prev: churnPrev.rate, format: "pct", hint: "Churned ÷ (paying at start + new in range)" }),
        metric({
          key: "onetime",
          label: "One-time revenue",
          value: lifetimeNow * LIFETIME.amountCents,
          prev: lifetimePrev * LIFETIME.amountCents,
          format: "cents",
          spark: lifetimeSpark,
          hint: `${LIFETIME.name} purchases at list price (${LIFETIME.price}); no MRR`,
        }),
      ];

      const atEnd = plansAt(f, end);
      const planMix = PLAN_ORDER.map((p) => {
        let mrr = 0;
        let n = 0;
        for (const e of atEnd.values()) if (e.subjectType === p.subject && e.toPlan === p.plan && e.mrrCents > 0) (mrr += e.mrrCents), n++;
        return { key: p.key, label: planLabel(p.subject, p.plan), mrrCents: mrr, accounts: n };
      });
      const bySubject = (["user", "shop", "brand"] as PlanSubject[]).map((t) => {
        let mrr = 0;
        let n = 0;
        for (const e of atEnd.values()) if (e.subjectType === t && e.mrrCents > 0) (mrr += e.mrrCents), n++;
        return { key: t, label: SUBJECT_LABEL[t], mrrCents: mrr, accounts: n };
      });
      let lifetimeHolders = 0;
      for (const e of atEnd.values()) if (e.subjectType === "user" && e.interval === "lifetime" && e.toPlan !== "free") lifetimeHolders++;

      const changes = planChanges(f, from, end).map((c) => {
        const w = who(f, c.e.subjectType, c.e.subjectId);
        return {
          name: w.name,
          accountType: w.accountType,
          customerId: w.customerId,
          fromPlan: planLabel(c.e.subjectType, c.e.fromPlan),
          toPlan: planLabel(c.e.subjectType, c.e.toPlan),
          interval: c.e.interval,
          mrrDeltaCents: c.delta,
          at: c.e.at.toISOString(),
          kind: c.kind,
          estimated: c.e.source === "baseline",
        };
      });
      changes.sort((a, b) => b.at.localeCompare(a.at));
      const upgrades = changes.filter((c) => c.kind === "upgrade").slice(0, 100);
      const cancellations = changes.filter((c) => c.kind !== "upgrade").slice(0, 100);

      const reconciliation = reconcile(f, stripe, now);
      const source: "stripe" | "plan-log" = stripe?.available ? "stripe" : "plan-log";

      res.json({
        range: rangePayload(range),
        source,
        stripe: stripe ? (stripe.available ? stripe.mode : "error") : "off",
        cards,
        mrr: { now: cur.mrr, prevEnd: prev.mrr, arr: cur.mrr * 12, paying: cur.paying, arpa: cur.arpa },
        series: perBucket.map((p) => ({ t: p.t, mrr: p.mrr, paying: p.paying })),
        movements: {
          buckets: perBucket.map(({ t, start, new: n, expansion, reactivation, contraction, churn, end: e, balanced }) => ({ t, start, new: n, expansion, reactivation, contraction, churn, end: e, balanced })),
          total: { ...total, balanced: rollsForward(total) },
          prevTotal: { ...prevTotal, balanced: rollsForward(prevTotal) },
        },
        planMix,
        bySubject,
        lifetime: { inRange: lifetimeNow, prev: lifetimePrev, amountCents: lifetimeNow * LIFETIME.amountCents, holders: lifetimeHolders, listPriceCents: LIFETIME.amountCents },
        churn: { ...churnNow, prev: churnPrev },
        upgrades,
        cancellations,
        reconciliation,
      });
    }),
  );
}
