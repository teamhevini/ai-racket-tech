import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { CohortGrid, TrendChart } from "../charts";
import { fmt, type Format, type Token } from "../lib";
import { ErrorNote, LoadingGrid, Panel, SectionHeader } from "../ui";

type AccountType = "player" | "stringer" | "string_brand" | "racket_brand" | "retailer";
interface Liquidity {
  activePlayers: number;
  activeShops: number;
  playersPerShop: number | null;
  appBookings: number;
  bookingRate: number | null;
  fillRate: number | null;
  utilisation: number | null;
  gmvCents: number;
}
interface InvestorsData {
  asOf: string;
  headline: {
    gmv30Cents?: number;
    totalAccounts: number;
    mau: number;
    mrrCents: number;
    arrCents: number;
    payingAccounts: number;
    momAccounts: number | null;
    momMrr: number | null;
    cmgrAccounts3: number | null;
    cmgrAccounts6: number | null;
    cmgrMrr3: number | null;
    cmgrMrr6: number | null;
  };
  series: Array<{ t: string; label: string; accounts: number; signups: Record<AccountType, number>; mau: number; mrrCents: number; liquidity: Liquidity }>;
  cohorts: Array<{ cohort: string; t: string; size: number; values: Array<number | null> }>;
}

const TYPES: Array<{ key: AccountType; label: string; color: Token }> = [
  { key: "player", label: "Players", color: "grass" },
  { key: "stringer", label: "Stringers", color: "hard" },
  { key: "string_brand", label: "String brands", color: "clay" },
  { key: "racket_brand", label: "Racket brands", color: "brand" },
  { key: "retailer", label: "Retailers", color: "ball" },
];

const asOfFmt = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });
const growth = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`);

/** Charts read the theme from data-theme; print always uses the light palette. */
function usePrintLight() {
  const saved = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    const before = () => {
      if (saved.current === undefined) saved.current = document.documentElement.dataset.theme ?? "light";
      document.documentElement.dataset.theme = "light";
    };
    const after = () => {
      if (saved.current) document.documentElement.dataset.theme = saved.current;
      saved.current = undefined;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return () => {
    // Flip to light first and let charts re-render before the print snapshot.
    saved.current = document.documentElement.dataset.theme ?? "light";
    document.documentElement.dataset.theme = "light";
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => window.print(), 50)));
  };
}

function Headline({ items }: { items: Array<{ label: string; value: string; sub?: string }> }) {
  return (
    <div className="cc-avoid-break overflow-hidden rounded-xl bg-board text-board-ink ring-1 ring-board-line">
      <dl className="grid grid-cols-2 gap-px bg-board-line sm:grid-cols-3 lg:grid-cols-5">
        {items.map((it) => (
          <div key={it.label} className="min-w-0 bg-board px-4 py-3">
            <dt className="truncate text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-board-muted">{it.label}</dt>
            <dd className="score mt-1 text-2xl font-semibold leading-tight sm:text-3xl">{it.value}</dd>
            {it.sub && <dd className="score mt-0.5 truncate text-[0.6875rem] text-board-muted">{it.sub}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

function SmallChart({ title, def, data, format, color, kind = "line" }: { title: string; def: string; data: Array<{ t: string; v: number | null }>; format: Format; color: Token; kind?: "line" | "bar" }) {
  const last = [...data].reverse().find((p) => p.v != null)?.v ?? null;
  return (
    <div className="cc-avoid-break min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="truncate text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-muted">{title}</h3>
        <span className="score text-sm font-semibold">{last == null ? "—" : fmt(last, format)}</span>
      </div>
      <TrendChart data={data} series={[{ key: "v", label: title, color }]} format={format} kind={kind} bucket="month" height={130} />
      <p className="mt-1 text-xs leading-snug text-muted">{def}</p>
    </div>
  );
}

const DEFINITIONS: Array<[string, string]> = [
  ["Accounts", "Every signed-up account except 10IS staff: players, stringers, brands and retailers."],
  ["MAU", "Accounts that did anything in the last 30 days (signed in, searched, saved a racket, booked, got a booking)."],
  ["MRR / ARR", "Monthly recurring revenue at list price, annual plans counted as 1/12 a month, from the plan log. ARR = MRR × 12. Lifetime purchases are one-off and not included."],
  ["Paying accounts", "Players, shops and brands on a recurring paid plan."],
  ["CMGR", "Compound monthly growth: (end ÷ start)^(1/n) − 1, n = months between the two points. Blank when the start is zero."],
  ["Retention", "Share of each signup month's accounts that were active in each later month (M0 = signup month)."],
  ["Liquidity", "Active shop = had a booking in the month or is taking bookings. Fill rate leaves out requests the shop hasn't answered yet."],
];

export default function Investors() {
  // Fixed trailing 12 months: no range in the query.
  const q = useQuery<InvestorsData>({ queryKey: ["/api/admin/cc/investors"] });
  const print = usePrintLight();
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <LoadingGrid cards={5} />;
  const d = q.data;
  const h = d.headline;
  const asOf = asOfFmt.format(new Date(d.asOf));
  const s = d.series;
  // Per-month figures (activity, signups, liquidity, cohorts) only count finished months:
  // on the 1st, "December so far" would read as a collapse. Point-in-time lines keep today.
  const asOfDate = new Date(d.asOf);
  const thisMonth = `${asOfDate.getUTCFullYear()}-${String(asOfDate.getUTCMonth() + 1).padStart(2, "0")}`;
  const partial = s.length > 1 && s[s.length - 1].t.startsWith(thisMonth);
  const done = partial ? s.slice(0, -1) : s;
  const doneCohorts = partial
    ? d.cohorts.filter((c) => !c.t.startsWith(thisMonth)).map((c) => ({ ...c, values: c.values.slice(0, -1) }))
    : d.cohorts;
  const L = (k: keyof Liquidity) => done.map((p) => ({ t: p.t, v: p.liquidity[k] }));
  const latest = s[s.length - 1];

  return (
    <div className="space-y-3">
      <SectionHeader
        title="10IS at a glance"
        description={<>Trailing 12 months, monthly · as of {asOf}</>}
        actions={
          <>
            <button
              type="button"
              onClick={print}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-board px-3 text-sm font-semibold text-board-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            >
              <Printer className="size-4" aria-hidden /> Print / Save as PDF
            </button>
            <a
              href="/api/admin/cc/investors.csv"
              download
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-sm font-semibold text-ink ring-1 ring-line/70 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
            >
              <Download className="size-4" aria-hidden /> Download CSV
            </a>
          </>
        }
      />

      <Headline
        items={[
          { label: "Accounts", value: fmt(h.totalAccounts), sub: `${growth(h.momAccounts)} MoM` },
          { label: "MAU", value: fmt(h.mau), sub: "active, last 30 days" },
          { label: "MRR", value: fmt(h.mrrCents, "cents"), sub: `${growth(h.momMrr)} MoM` },
          { label: "ARR", value: fmt(h.arrCents, "cents", { compact: true }), sub: "MRR × 12" },
          { label: "Paying", value: fmt(h.payingAccounts), sub: "recurring plans" },
          { label: "Accounts CMGR · 3M", value: growth(h.cmgrAccounts3) },
          { label: "Accounts CMGR · 6M", value: growth(h.cmgrAccounts6) },
          { label: "MRR CMGR · 3M", value: growth(h.cmgrMrr3) },
          { label: "MRR CMGR · 6M", value: growth(h.cmgrMrr6) },
          { label: "GMV · 30 days", value: fmt(d.headline.gmv30Cents ?? 0, "cents", { compact: true }), sub: "collected bookings" },
        ]}
      />

      <div className="grid gap-3 md:grid-cols-2">
        <Panel title="Accounts" subtitle="Total at each month end">
          <TrendChart data={s.map((p) => ({ t: p.t, v: p.accounts }))} series={[{ key: "v", label: "Accounts", color: "grass" }]} bucket="month" height={220} />
        </Panel>
        <Panel title="Monthly active accounts" subtitle={partial ? "Distinct accounts active in the month · finished months" : "Distinct accounts active in the month"}>
          <TrendChart data={done.map((p) => ({ t: p.t, v: p.mau }))} series={[{ key: "v", label: "MAU", color: "hard" }]} kind="bar" bucket="month" height={220} />
        </Panel>
        <Panel title="MRR" subtitle="At each month end, list price">
          <TrendChart data={s.map((p) => ({ t: p.t, v: p.mrrCents }))} series={[{ key: "v", label: "MRR", color: "grass" }]} format="cents" bucket="month" height={220} />
        </Panel>
        <Panel title="New signups by type" subtitle={partial ? "Per month · finished months" : "Per month"}>
          <TrendChart
            data={done.map((p) => ({ t: p.t, ...Object.fromEntries(TYPES.map((x) => [x.key, p.signups[x.key]])) }))}
            series={TYPES.map((x) => ({ key: x.key, label: x.label, color: x.color }))}
            kind="bar"
            stacked
            legend
            bucket="month"
            height={220}
          />
        </Panel>
      </div>

      <Panel title="Retention by signup month" subtitle="% of each month's new accounts active in later months (M0 = signup month)">
        <CohortGrid cohorts={doneCohorts.map((c) => ({ cohort: c.cohort, size: c.size, values: c.values }))} />
      </Panel>

      <Panel title="Marketplace liquidity" subtitle="Players and stringers finding each other through 10IS">
        <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
          <SmallChart title="Players per active shop" format="ratio" color="hard" data={L("playersPerShop")} def="Active players ÷ shops that had a booking or are taking bookings." />
          <SmallChart title="Booking rate" format="pct" color="grass" data={L("bookingRate")} def="App bookings ÷ active players in the month." />
          <SmallChart title="Fill rate" format="pct" color="clay" data={L("fillRate")} def="Bookings the shop accepted (through to collected) ÷ bookings answered." />
          <SmallChart title="Shop utilisation" format="pct" color="ball" data={L("utilisation")} def="Share of listed shops with at least one booking in the month." />
        </div>
        <div className="mt-6 border-t border-line/70 pt-4">
          <SmallChart title="GMV, collected bookings" format="cents" color="grass" kind="bar" data={L("gmvCents")} def="Stringing price of bookings collected in the month. 10IS doesn't take a cut today; shown for scale." />
        </div>
      </Panel>

      <footer className="cc-avoid-break rounded-xl bg-surface p-4 ring-1 ring-line/80">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted">As of {asOf} · definitions</p>
        <dl className="mt-2 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
          {DEFINITIONS.map(([k, v]) => (
            <div key={k}>
              <dt className="inline font-semibold text-ink">{k}: </dt>
              <dd className="inline text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </footer>
    </div>
  );
}
