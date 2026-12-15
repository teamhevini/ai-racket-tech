import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { CompareChart, Donut, TrendChart } from "../charts";
import { ago, fmt, fmtChange, useCc, type Metric, type Point, type RangeInfo, type Token } from "../lib";
import { BarList, ErrorNote, LoadingGrid, Panel, ScoreCard, ScoreGrid, Scoreboard, SectionHeader } from "../ui";

interface Row {
  key: string;
  label: string;
  value: number;
}
interface EngagementData {
  range: RangeInfo;
  stickiness: { cards: Metric[]; series: Array<{ t: string; dau: number; wau: number; mau: number; ratio: number }> };
  recommendations: { cards: Metric[]; trend: { current: Point[]; previous: Point[] }; confidence: Row[] };
  bookings: { cards: Metric[]; funnel: Row[]; exits: Row[]; sources: Row[]; series: Array<{ t: string; app: number; walkins: number; collected: number }> };
  rackets: { cards: Metric[] };
  reminders: { racketsOn: number; playersOn: number; cards: Metric[] };
  searches: { cards: Metric[] };
}

const SOURCE_COLOR: Record<string, Token> = { app: "grass", reminder: "ball", sample: "clay", profile: "hard", "walk-in": "muted" };
const CONF_COLOR: Record<string, Token> = { high: "grass", medium: "hard", estimated: "clay" };

/** Requested → collected as stepped bars, with the step-to-step conversion between them. */
function Funnel({ steps, exits }: { steps: Row[]; exits: Row[] }) {
  const top = steps[0]?.value ?? 0;
  if (!top) return <p className="py-6 text-center text-sm text-muted">No app bookings in this range yet.</p>;
  return (
    <div>
      <ol className="space-y-0.5" aria-label="Booking funnel">
        {steps.map((s, i) => {
          const prev = i ? steps[i - 1].value : null;
          const conv = prev ? Math.round((s.value / prev) * 100) : null;
          return (
            <li key={s.key}>
              {conv != null && (
                <p className="score py-0.5 pl-2 text-[0.625rem] text-faint" aria-label={`${conv}% continue to ${s.label}`}>
                  ↓ {conv}%
                </p>
              )}
              <div className="relative flex items-center gap-3 overflow-hidden rounded-md px-2 py-1.5 text-sm">
                <span className="absolute inset-y-0 left-0 rounded-md bg-grass/20" style={{ width: `${Math.max(2, (s.value / top) * 100)}%` }} aria-hidden />
                <span className="relative min-w-0 flex-1 truncate font-medium">{s.label}</span>
                <span className="score relative text-xs text-muted">{Math.round((s.value / top) * 100)}%</span>
                <span className="score relative w-10 text-right font-semibold">{fmt(s.value)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-line/70 pt-3 text-xs text-muted">
        {exits.map((e) => (
          <span key={e.key}>
            <span className="score font-semibold text-brand">{fmt(e.value)}</span> {e.label.toLowerCase()}
          </span>
        ))}
      </p>
    </div>
  );
}

const vs = (m?: Metric) => (m && m.prev != null ? `${fmtChange(m.change)} vs ${fmt(m.prev, m.format)}` : undefined);

export default function Engagement() {
  const q = useCc<EngagementData>("/api/admin/cc/engagement");
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <LoadingGrid />;
  const d = q.data;
  const byKey = (cards: Metric[]) => Object.fromEntries(cards.map((c) => [c.key, c])) as Record<string, Metric>;
  const st = byKey(d.stickiness.cards);
  const bk = byKey(d.bookings.cards);

  return (
    <div className="space-y-3">
      <SectionHeader title="Engagement" description={<>How often people come back and what they do · {d.range.label.toLowerCase()} vs the period before.</>} />

      <Scoreboard
        items={[
          { label: "DAU", value: fmt(st.dau?.value), sub: vs(st.dau) },
          { label: "WAU", value: fmt(st.wau?.value), sub: vs(st.wau) },
          { label: "MAU", value: fmt(st.mau?.value), sub: vs(st.mau) },
          { label: "Stickiness", value: fmt(st.stickiness?.value, "pct"), sub: vs(st.stickiness) },
        ]}
      />

      <Panel title="Active accounts" subtitle="DAU, WAU and MAU at each point">
        <TrendChart
          kind="line"
          bucket={d.range.bucket}
          legend
          data={d.stickiness.series.map((p) => ({ t: p.t, dau: p.dau, wau: p.wau, mau: p.mau }))}
          series={[
            { key: "mau", label: "MAU", color: "hard" },
            { key: "wau", label: "WAU", color: "clay" },
            { key: "dau", label: "DAU", color: "grass" },
          ]}
        />
      </Panel>

      <h2 className="pt-3 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted">Bookings</h2>
      <ScoreGrid>
        {d.bookings.cards.map((m) => (
          <ScoreCard key={m.key} m={m} invert={m.key === "cancel" || m.key === "turnaround"} />
        ))}
      </ScoreGrid>
      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Booking funnel" subtitle="App bookings made in range, by furthest step reached">
          <Funnel steps={d.bookings.funnel} exits={d.bookings.exits} />
        </Panel>
        <Panel title="Bookings over time" subtitle="App bookings vs walk-ins, and collections" className="lg:col-span-2">
          <TrendChart
            kind="bar"
            bucket={d.range.bucket}
            legend
            data={d.bookings.series}
            series={[
              { key: "app", label: "App", color: "grass" },
              { key: "walkins", label: "Walk-ins", color: "faint" },
              { key: "collected", label: "Collected", color: "hard" },
            ]}
          />
        </Panel>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Where bookings come from" subtitle="All bookings in range, walk-ins included">
          <Donut centerLabel="bookings" rows={d.bookings.sources.map((s) => ({ ...s, color: SOURCE_COLOR[s.key] }))} />
        </Panel>
        <Panel title="GMV" subtitle={`Collected restrings · avg ticket ${fmt(bk.ticket?.value, "cents")}`}>
          <CompareChart current={bk.gmv?.spark ?? []} format="cents" bucket={d.range.bucket} label="GMV" height={200} />
        </Panel>
      </div>

      <h2 className="pt-3 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted">AI setups</h2>
      <ScoreGrid>
        {d.recommendations.cards.map((m) => (
          <ScoreCard key={m.key} m={m} />
        ))}
      </ScoreGrid>
      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="AI setups" subtitle="This period vs previous (dashed)" className="lg:col-span-2">
          <CompareChart current={d.recommendations.trend.current} previous={d.recommendations.trend.previous} bucket={d.range.bucket} label="AI setups" />
        </Panel>
        <Panel title="Confidence" subtitle="How sure the engine was, in range">
          <Donut centerLabel="setups" rows={d.recommendations.confidence.map((c) => ({ ...c, color: CONF_COLOR[c.key] }))} />
        </Panel>
      </div>

      <h2 className="pt-3 text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted">Bag, reminders and search</h2>
      <ScoreGrid>
        {[...d.rackets.cards, ...d.searches.cards].map((m) => (
          <ScoreCard key={m.key} m={m} />
        ))}
      </ScoreGrid>
      <Panel title="Restring reminders" subtitle="Switched on now, and what they led to in range">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <BarList
            tone="ball"
            rows={[
              { key: "players", label: "Accounts with reminders on", value: d.reminders.playersOn },
              { key: "rackets", label: "Rackets with reminders on", value: d.reminders.racketsOn },
            ]}
          />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {d.reminders.cards.map((m) => (
              <ScoreCard key={m.key} m={m} className="bg-surface-2/60" />
            ))}
          </div>
        </div>
      </Panel>
      <Requests />
    </div>
  );
}

interface RequestsPayload {
  courtWaitlist: number;
  open: number;
  requests: Array<{ id: number; business: string; need: string; size: string; email: string; note: string | null; answered: boolean; createdAt: string }>;
}

/** Contact form requests, and how many players asked to hear when court booking opens. */
function Requests() {
  const key = ["/api/admin/cc/requests"] as const;
  const qc = useQueryClient();
  const q = useQuery<RequestsPayload>({ queryKey: key });
  const mark = useMutation({
    mutationFn: (x: { id: number; answered: boolean }) => api("PATCH", `${key[0]}/${x.id}`, { answered: x.answered }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return null;
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <Panel title="Court booking" subtitle="Players who tapped “Tell me when it opens”">
        <p className="text-4xl font-semibold tabular-nums">{fmt(q.data.courtWaitlist)}</p>
      </Panel>
      <Panel title="Contact form" subtitle={`${q.data.open} waiting for an answer`} bodyClassName="p-0">
        <ul className="divide-y divide-line/60">
          {q.data.requests.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">
                  {r.need} <span className="font-normal text-muted">· {r.business} · {r.size}</span>
                </p>
                <a href={`mailto:${r.email}`} className="break-all text-muted underline underline-offset-4">{r.email}</a>
                {r.note && <p className="mt-1 whitespace-pre-wrap break-words">{r.note}</p>}
                <p className="text-xs text-faint">{ago(r.createdAt)}</p>
              </div>
              <button type="button" disabled={mark.isPending} onClick={() => mark.mutate({ id: r.id, answered: !r.answered })} className="shrink-0 rounded-full bg-surface-2 px-3 py-1.5 text-xs font-medium">
                {r.answered ? "Reopen" : "Mark answered"}
              </button>
            </li>
          ))}
          {!q.data.requests.length && <li className="px-4 py-8 text-center text-sm text-muted">No requests yet.</li>}
        </ul>
      </Panel>
    </div>
  );
}
