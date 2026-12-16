import { Link } from "wouter";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Donut, TrendChart } from "../charts";
import { CC, fmt, tickLabel, useCc, useCcHref, useTokens, type Metric, type RangeInfo, type Token } from "../lib";
import { ErrorNote, Hint, LoadingGrid, Panel, Pill, ScoreCard, ScoreGrid, SectionHeader, Table, type Column } from "../ui";

interface Move {
  t?: string;
  start: number;
  new: number;
  expansion: number;
  reactivation: number;
  contraction: number;
  churn: number;
  end: number;
  balanced: boolean;
}
interface Change {
  name: string;
  accountType: string;
  customerId: number | null;
  fromPlan: string;
  toPlan: string;
  interval: string | null;
  mrrDeltaCents: number;
  at: string;
  kind: "upgrade" | "downgrade" | "cancellation";
  estimated: boolean;
}
interface Mismatch {
  name: string;
  accountType: string;
  logPlan: string;
  logMrrCents: number;
  stripePlan: string;
  stripeMrrCents: number;
  issue: string;
}
interface RevenueData {
  range: RangeInfo;
  source: "stripe" | "plan-log";
  stripe: "test" | "live" | "error" | "off";
  cards: Metric[];
  mrr: { now: number; prevEnd: number; arr: number; paying: number; arpa: number };
  series: Array<{ t: string; mrr: number; paying: number }>;
  movements: { buckets: Move[]; total: Move; prevTotal: Move };
  planMix: Array<{ key: string; label: string; mrrCents: number; accounts: number }>;
  bySubject: Array<{ key: string; label: string; mrrCents: number; accounts: number }>;
  lifetime: { inRange: number; prev: number; amountCents: number; holders: number; listPriceCents: number };
  churn: { activeStart: number; added: number; churned: number; rate: number };
  upgrades: Change[];
  cancellations: Change[];
  reconciliation: {
    status: "off" | "error" | "ok" | "mismatch";
    error?: string;
    mode?: "test" | "live";
    logMrrCents: number;
    stripeMrrCents: number | null;
    logActive: number;
    stripeActive: number | null;
    mismatchCount?: number;
    mismatches: Mismatch[];
    seedExcluded: number;
    checkedAt?: string;
  };
}

const PLAN_COLOR: Record<string, Token> = { "user:pro": "c1", "user:club": "c2", "shop:pro": "c3", "brand:insights": "c4", "brand:partner": "c5" };
const MOVES: Array<{ key: keyof Move; label: string; color: Token; sign: 1 | -1 }> = [
  { key: "new", label: "New", color: "c1", sign: 1 },
  { key: "expansion", label: "Expansion", color: "c2", sign: 1 },
  { key: "reactivation", label: "Reactivation", color: "c3", sign: 1 },
  { key: "contraction", label: "Contraction", color: "c4", sign: -1 },
  { key: "churn", label: "Churn", color: "mark", sign: -1 },
];

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const signed = (c: number) => `${c > 0 ? "+" : c < 0 ? "−" : ""}${fmt(Math.abs(c), "cents")}`;

function sourceNote(d: RevenueData) {
  if (d.stripe === "test" || d.stripe === "live")
    return `Source: plan log, checked against Stripe (${d.stripe} mode). Numbers are list prices replayed from every plan change.`;
  if (d.stripe === "error") return "Source: plan log. Stripe couldn't be reached for the cross-check just now.";
  return "Source: plan log (Stripe isn't connected here). Numbers are list prices replayed from every plan change.";
}

/** Stacked bars: gains above zero, losses below. */
function MovementsChart({ rows, bucket }: { rows: Move[]; bucket: RangeInfo["bucket"] }) {
  const tokens = useTokens();
  const data = rows.map((r) => {
    const o: Record<string, number | string> = { t: r.t ?? "" };
    for (const m of MOVES) o[m.key] = m.sign * (r[m.key] as number);
    return o;
  });
  const tick = { fill: tokens.muted, fontSize: 12 };
  return (
    <div className="h-[240px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} stackOffset="sign" margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={tokens.line} vertical={false} />
          <XAxis dataKey="t" tick={tick} tickLine={false} axisLine={{ stroke: tokens.line }} tickFormatter={(v: string) => tickLabel(v, bucket)} minTickGap={28} />
          <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={(v: number) => `${v < 0 ? "−" : ""}${fmt(Math.abs(v), "cents", { compact: true })}`} />
          <ReferenceLine y={0} stroke={tokens.faint} />
          <Tooltip
            cursor={{ fill: tokens["surface-2"] }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="rounded-xl bg-panel px-3 py-2 text-panel-ink">
                  <p className="mb-1 text-xs text-panel-muted">{tickLabel(String(label), bucket)}</p>
                  {payload.map((p) => (
                    <p key={String(p.dataKey)} className="flex items-center gap-2 text-[0.8125rem]">
                      <span className="size-2 rounded-full ring-1 ring-panel-muted" style={{ background: p.color }} />
                      <span className="text-panel-muted">{p.name}</span>
                      <span className="tabular ml-auto pl-3 font-semibold">{signed(Number(p.value))}</span>
                    </p>
                  ))}
                </div>
              ) : null
            }
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} formatter={(v: string) => <span style={{ color: tokens.muted }}>{v}</span>} />
          {MOVES.map((m) => (
            <Bar key={m.key} dataKey={m.key} name={m.label} stackId="m" fill={tokens[m.color]} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Start → movements → end, the roll-forward in one line. */
function RollForward({ m }: { m: Move }) {
  const parts: Array<{ label: string; v: number; tone?: string }> = [
    { label: "Start", v: m.start },
    ...MOVES.map((x) => ({ label: x.label, v: x.sign * (m[x.key] as number), tone: x.sign > 0 ? "text-ink" : "text-muted" })),
    { label: "End", v: m.end },
  ];
  return (
    <div className="mt-6 grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-7">
      {parts.map((p) => (
        <div key={p.label} className="min-w-0">
          <p className="truncate text-[0.8125rem] text-muted">{p.label}</p>
          <p className={`text-[0.9375rem] font-semibold tabular ${p.tone ?? ""}`}>{p.tone ? signed(p.v) : fmt(p.v, "cents")}</p>
        </div>
      ))}
      <div className="col-span-3 flex items-start gap-2 text-sm text-muted sm:col-span-7">
        {m.balanced ? <CheckCircle2 className="size-3.5 text-grass" aria-hidden /> : <AlertTriangle className="size-3.5 text-clay" aria-hidden />}
        {m.balanced ? "Balances: start + new + reactivation + expansion − contraction − churn = end." : "Doesn't balance; check the plan log."}
      </div>
    </div>
  );
}

function ChangeTable({ rows, empty }: { rows: Change[]; empty: string }) {
  const href = useCcHref();
  const nameCell = (c: Change) =>
    c.customerId ? (
      <Link href={href(`${CC}/customers/${c.customerId}`)} className="font-medium hover:underline">
        {c.name}
      </Link>
    ) : (
      <span className="font-medium">{c.name}</span>
    );
  const columns: Column<Change>[] = [
    { key: "who", header: "Who", cell: (c) => <span className="whitespace-nowrap">{nameCell(c)}</span> },
    { key: "type", header: "Account", cell: (c) => <span className="whitespace-nowrap text-muted">{c.accountType}</span> },
    {
      key: "plan",
      header: "Plan",
      cell: (c) => (
        <span className="whitespace-nowrap">
          {c.fromPlan} → {c.toPlan}
          {c.interval === "year" && <span className="ml-1 text-xs text-muted">annual</span>}
          {c.interval === "lifetime" && <span className="ml-1 text-xs text-muted">lifetime</span>}
        </span>
      ),
    },
    { key: "mrr", header: "MRR Δ", align: "right", cell: (c) => <span className={c.mrrDeltaCents > 0 ? "text-grass" : c.mrrDeltaCents < 0 ? "text-danger" : "text-muted"}>{signed(c.mrrDeltaCents)}</span> },
    { key: "at", header: "Date", align: "right", cell: (c) => <span className="whitespace-nowrap text-muted">{dateFmt.format(new Date(c.at))}{c.estimated ? "*" : ""}</span> },
  ];
  return (
    <>
      <div className="hidden sm:block">
        <Table rows={rows} columns={columns} rowKey={(c) => `${c.name}-${c.at}-${c.toPlan}`} empty={empty} />
      </div>
      <ul className="-mx-4 divide-y divide-line sm:hidden">
        {rows.map((c) => (
          <li key={`${c.name}-${c.at}-${c.toPlan}`} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{nameCell(c)}</span>
              <span className="block truncate text-xs text-muted">
                {c.accountType} · {c.fromPlan} → {c.toPlan}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end">
              <span className={`tabular text-sm font-semibold ${c.mrrDeltaCents > 0 ? "text-grass" : c.mrrDeltaCents < 0 ? "text-danger" : "text-muted"}`}>{signed(c.mrrDeltaCents)}</span>
              <span className="tabular text-xs text-muted">{dateFmt.format(new Date(c.at))}</span>
            </span>
          </li>
        ))}
        {!rows.length && <li className="px-4 py-8 text-center text-sm text-muted">{empty}</li>}
      </ul>
    </>
  );
}

function Reconciliation({ r }: { r: RevenueData["reconciliation"] }) {
  const label = r.mode === "live" ? "Stripe (live mode)" : "Stripe (test mode)";
  if (r.status === "off")
    return <Hint>Stripe isn't connected in this environment, so there's nothing to compare against. Every number on this page comes from the plan log.</Hint>;
  if (r.status === "error")
    return (
      <div className="flex items-start gap-2 text-[0.9375rem] text-clay">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{r.error ?? "Couldn't reach Stripe."}</span>
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { k: "Plan log MRR", v: fmt(r.logMrrCents, "cents") },
          { k: `${label} MRR`, v: fmt(r.stripeMrrCents, "cents") },
          { k: "Paying (log)", v: fmt(r.logActive) },
          { k: "Active subs (Stripe)", v: fmt(r.stripeActive) },
        ].map((x) => (
          <div key={x.k} className="min-w-0">
            <p className="truncate text-[0.8125rem] text-muted">{x.k}</p>
            <p className="text-[1.375rem] font-bold tabular">{x.v}</p>
          </div>
        ))}
      </div>
      {r.status === "ok" ? (
        <p className="flex items-center gap-2 text-sm text-grass">
          <CheckCircle2 className="size-4" aria-hidden /> Every paying account matches {label}.
        </p>
      ) : (
        <>
          <p className="flex items-center gap-2 text-sm text-clay">
            <AlertTriangle className="size-4" aria-hidden /> {r.mismatchCount ?? r.mismatches.length} account{(r.mismatchCount ?? r.mismatches.length) === 1 ? "" : "s"} differ between the plan log and Stripe.
          </p>
          <ul className="-mx-4 divide-y divide-line border-t border-line sm:-mx-5">
            {r.mismatches.map((m, i) => (
              <li key={`${m.name}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {m.accountType} · {m.issue}
                  </span>
                </span>
                <span className="tabular shrink-0 text-xs">
                  <span className="text-muted">log</span> {m.logPlan} {fmt(m.logMrrCents, "cents")}
                  <span className="mx-1.5 text-muted">vs</span>
                  <span className="text-muted">Stripe</span> {m.stripePlan} {fmt(m.stripeMrrCents, "cents")}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {r.seedExcluded > 0 && <Hint>{r.seedExcluded} demo account{r.seedExcluded === 1 ? "" : "s"} from the preview seed left out (they have no Stripe subscription by design).</Hint>}
    </div>
  );
}

export default function Revenue() {
  const q = useCc<RevenueData>("/api/admin/cc/revenue");
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <LoadingGrid cards={6} />;
  const d = q.data;
  const t = d.movements.total;
  return (
    <div className="space-y-3">
      <SectionHeader
        title="Revenue"
        description={
          <>
            MRR, churn and plan changes · {d.range.label.toLowerCase()} vs the period before.
          </>
        }
      />
      <p className="-mt-3 flex flex-wrap items-center gap-2 pb-3 text-sm text-muted">
        <Pill tone={d.source === "stripe" ? "grass" : "hard"}>{d.source === "stripe" ? `Stripe ${d.stripe === "live" ? "live" : "test"} mode` : "Plan log"}</Pill>
        {sourceNote(d)}
      </p>

      <ScoreGrid className="lg:grid-cols-3 xl:grid-cols-6">
        {d.cards.map((m) => (
          <ScoreCard key={m.key} m={m} invert={m.key === "churn"} />
        ))}
      </ScoreGrid>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="MRR" subtitle={`At the end of each ${d.range.bucket}`} className="lg:col-span-2">
          <TrendChart data={d.series.map((p) => ({ t: p.t, mrr: p.mrr }))} series={[{ key: "mrr", label: "MRR", color: "c1" }]} format="cents" bucket={d.range.bucket} />
        </Panel>
        <Panel title="MRR by plan" subtitle="Now">
          <Donut centerLabel="MRR" format="cents" rows={d.planMix.map((p) => ({ key: p.key, label: `${p.label} · ${p.accounts}`, value: p.mrrCents, color: PLAN_COLOR[p.key] }))} />
          <ul className="mt-6 grid grid-cols-3 gap-2 border-t border-line pt-4">
            {d.bySubject.map((s) => (
              <li key={s.key} className="min-w-0">
                <p className="truncate text-[0.8125rem] text-muted">{s.label}</p>
                <p className="text-[1.0625rem] font-semibold tabular">{fmt(s.mrrCents, "cents", { compact: true })}</p>
                <p className="tabular text-xs text-muted">{s.accounts} paying</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted">
            {d.lifetime.holders} lifetime Pro player{d.lifetime.holders === 1 ? "" : "s"} (one-off, no MRR).
          </p>
        </Panel>
      </div>

      <Panel title="MRR movements" subtitle={`Per ${d.range.bucket}: gains above the line, losses below`}>
        {d.movements.buckets.some((b) => MOVES.some((m) => (b[m.key] as number) !== 0)) ? (
          <MovementsChart rows={d.movements.buckets} bucket={d.range.bucket} />
        ) : (
          <p className="py-10 text-center text-sm text-muted">No MRR movements in this range.</p>
        )}
        <RollForward m={t} />
      </Panel>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Upgrades" subtitle={`${d.upgrades.length} in range`}>
          <ChangeTable rows={d.upgrades} empty="No upgrades in this range." />
        </Panel>
        <Panel title="Cancellations & downgrades" subtitle={`${d.cancellations.length} in range · subscriber churn ${fmt(d.churn.rate, "pct")} (${d.churn.churned} of ${d.churn.activeStart + d.churn.added})`}>
          <ChangeTable rows={d.cancellations} empty="No cancellations in this range." />
        </Panel>
      </div>
      {[...d.upgrades, ...d.cancellations].some((c) => c.estimated) && (
        <Hint>* Plans bought before the plan log existed are dated at signup.</Hint>
      )}

      <Panel
        title="Reconciliation"
        subtitle="Plan log vs what Stripe bills"
        action={
          d.reconciliation.status === "ok" ? (
            <Pill tone="grass">
              <CheckCircle2 className="size-3" aria-hidden /> Matches
            </Pill>
          ) : d.reconciliation.status === "mismatch" ? (
            <Pill tone="clay">
              <AlertTriangle className="size-3" aria-hidden /> {d.reconciliation.mismatchCount} to check
            </Pill>
          ) : undefined
        }
      >
        <Reconciliation r={d.reconciliation} />
      </Panel>

      <p className="flex flex-wrap items-center gap-x-1.5 pt-3 text-sm text-muted">
        One-time revenue counts {fmt(d.lifetime.listPriceCents, "cents")} lifetime purchases at list price.{" "}
        <Link href={`${CC}/investors`} className="inline-flex items-center min-h-11 gap-1 font-medium text-ink">
          Investor view <ArrowRight className="size-3" />
        </Link>
      </p>
    </div>
  );
}
