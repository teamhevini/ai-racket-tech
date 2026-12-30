import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { CompareChart, Donut } from "../charts";
import { CC, ago, fmt, useCc, useCcHref, type Metric, type RangeInfo, type Token } from "../lib";
import { BarList, ErrorNote, LoadingGrid, Panel, ScoreCard, ScoreGrid, Scoreboard, SectionHeader } from "../ui";

interface Overview {
  range: RangeInfo;
  cards: Metric[];
  live: { activeLastHour: number; activeToday: number; bookingsOpen: number; totalCustomers: number; payingAccounts: number };
  byType: Array<{ type: string; label: string; total: number; inRange: number }>;
  topCities: Array<{ city: string; state: string; n: number }>;
  recent: Array<{ id: number; name: string; accountType: string; planLabel: string; city: string | null; state: string | null; createdAt: string }>;
  signupTrend: { current: Array<{ t: string; v: number }>; previous: Array<{ t: string; v: number }> };
}

/** Where each headline card drills down to. */
const DRILL: Record<string, string> = {
  signups: `${CC}/customers`,
  active: `${CC}/engagement`,
  mrr: `${CC}/revenue`,
  bookings: `${CC}/engagement`,
  recommendations: `${CC}/engagement`,
  business: `${CC}/customers?type=business`,
  rackets: `${CC}/engagement`,
  searches: `${CC}/markets`,
};

const TYPE_COLOR: Record<string, Token> = { player: "c1", stringer: "c2", string_brand: "c3", racket_brand: "c4", retailer: "c5" };
export const TYPE_SHORT: Record<string, string> = { player: "Player", stringer: "Stringer", string_brand: "String brand", racket_brand: "Racket brand", retailer: "Retailer" };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Home() {
  const q = useCc<Overview>("/api/admin/cc/overview");
  const href = useCcHref();
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <LoadingGrid />;
  const d = q.data;
  return (
    <div className="space-y-3">
      <SectionHeader title={greeting()} description={<>Here’s how 10IS is doing · {d.range.label.toLowerCase()} vs the period before.</>} />

      <Scoreboard
        live
        items={[
          { label: "Active · 1h", value: fmt(d.live.activeLastHour) },
          { label: "Active · 24h", value: fmt(d.live.activeToday) },
          { label: "Open bookings", value: fmt(d.live.bookingsOpen) },
          { label: "Accounts", value: fmt(d.live.totalCustomers) },
          { label: "Paying", value: fmt(d.live.payingAccounts) },
        ]}
      />

      <ScoreGrid>
        {d.cards.map((m) => (
          <ScoreCard key={m.key} m={m} href={DRILL[m.key] ? href(DRILL[m.key]) : undefined} />
        ))}
      </ScoreGrid>

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Signups" subtitle="This period vs previous (dashed)" className="lg:col-span-2">
          <CompareChart current={d.signupTrend.current} previous={d.signupTrend.previous} bucket={d.range.bucket} label="Signups" />
        </Panel>
        <Panel title="Accounts by type" subtitle="All time">
          <Donut
            centerLabel="accounts"
            rows={d.byType.map((t) => ({ key: t.type, label: t.label, value: t.total, color: TYPE_COLOR[t.type] }))}
          />
          <p className="mt-3 text-xs text-muted">
            {d.byType.map((t) => `${t.inRange} ${TYPE_SHORT[t.type].toLowerCase()}${t.inRange === 1 ? "" : "s"}`).join(" · ")} new in range
          </p>
        </Panel>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel
          title="Where new accounts are"
          subtitle="Home city of signups in range"
          action={
            <Link href={href(`${CC}/markets`)} className="-my-2.5 inline-flex min-h-11 items-center gap-1 text-sm font-medium">
              Markets <ArrowRight className="size-4" />
            </Link>
          }
        >
          <BarList
            rows={d.topCities.map((c) => ({ key: `${c.city}|${c.state}`, label: c.city, sub: c.state, value: c.n }))}
            empty="No signups with a home city in this range yet."
          />
        </Panel>
        <Panel
          title="Latest signups"
          action={
            <Link href={href(`${CC}/customers`)} className="-my-2.5 inline-flex min-h-11 items-center gap-1 text-sm font-medium">
              All customers <ArrowRight className="size-4" />
            </Link>
          }
          bodyClassName="p-0 sm:p-0"
        >
          <ul className="divide-y divide-line">
            {d.recent.map((u) => (
              <li key={u.id}>
                <Link href={href(`${CC}/customers/${u.id}`)} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2 sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium">{u.name}</span>
                    <span className="block truncate text-xs text-muted">{[u.city, u.state].filter(Boolean).join(", ") || "No location yet"}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="text-sm">{TYPE_SHORT[u.accountType] ?? u.accountType}</span>
                    <span className="tabular text-xs text-muted">{ago(u.createdAt)}</span>
                  </span>
                </Link>
              </li>
            ))}
            {!d.recent.length && <li className="px-4 py-8 text-center text-sm text-muted">No accounts yet.</li>}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
