import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ChevronLeft, ChevronRight, Download, KeyRound, MailX, Search } from "lucide-react";
import { TrendChart } from "../charts";
import { CC, ago, fmt, useCc, useCcHref, useRange, type Metric, type RangeInfo, type Token } from "../lib";
import { ErrorNote, LoadingGrid, Panel, Pill, ScoreCard, ScoreGrid, Scoreboard, SectionHeader, Table, type Column } from "../ui";
import { cn } from "@/lib/utils";

export interface CustomerRow {
  id: number;
  name: string;
  email: string;
  accountType: string;
  typeLabel: string;
  plan: string;
  planKey: string;
  planLabel: string;
  paid: boolean;
  businessName: string | null;
  homeCity: string | null;
  homeState: string | null;
  homeZip: string | null;
  locationSource: string | null;
  signupSource: string | null;
  signupMedium: string | null;
  signupCampaign: string | null;
  activated: boolean;
  createdAt: string;
  lastActiveAt: string | null;
  counts: { recommendations: number; rackets: number; bookingsMade: number; bookingsReceived: number };
  emailMarketing: boolean;
  unsubscribed: boolean;
  hasPassword: boolean;
  demo: boolean;
  isAdmin: boolean;
}

interface CustomersResponse {
  range: RangeInfo;
  totals: { all: number; inRange: number; paid: number; withPassword: number; marketingOptIn: number; withLocation: number; withSource: number; activated: number };
  all: Metric;
  types: Array<{ type: string; label: string; total: number; inRange: number; metric: Metric }>;
  plans: Array<{ key: string; plan: string; subject: string; label: string; total: number; paid: boolean }>;
  signupsByType: Array<Record<string, number | string>>;
  bySource: SourceRow[];
  byCampaign: SourceRow[];
  page: number;
  pageSize: number;
  pages: number;
  matched: number;
  rows: CustomerRow[];
}

interface SourceRow {
  key: string;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  label: string;
  inRange: number;
  activatedInRange: number;
  total: number;
  activatedTotal: number;
}

/** "google / cpc / spring" for a profile; null when they came direct. */
export const sourceLabel = (r: { signupSource: string | null; signupMedium: string | null; signupCampaign: string | null }) =>
  r.signupSource || r.signupMedium || r.signupCampaign ? [r.signupSource ?? "?", r.signupMedium ?? "?", r.signupCampaign ?? "?"].join(" / ") : null;

export const TYPE_SHORT: Record<string, string> = { player: "Player", stringer: "Stringer", string_brand: "String brand", racket_brand: "Racket brand", retailer: "Retailer" };
export const TYPE_TONE: Record<string, "grass" | "hard" | "clay" | "brand" | "ball"> = { player: "grass", stringer: "hard", string_brand: "clay", racket_brand: "brand", retailer: "ball" };
const TYPE_COLOR: Record<string, Token> = { player: "grass", stringer: "hard", string_brand: "clay", racket_brand: "brand", retailer: "ball" };
const TYPE_OPTIONS = [
  { v: "", label: "All" },
  { v: "player", label: "Players" },
  { v: "business", label: "Business" },
  { v: "stringer", label: "Stringers" },
  { v: "string_brand", label: "String brands" },
  { v: "racket_brand", label: "Racket brands" },
  { v: "retailer", label: "Retailers" },
];
const SORT_OPTIONS = [
  { v: "newest", label: "Newest first" },
  { v: "oldest", label: "Oldest first" },
  { v: "active", label: "Recently active" },
  { v: "name", label: "Name A–Z" },
];
const FILTER_KEYS = ["q", "type", "plan", "source", "inRange", "sort", "page"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

/** List filters live in the URL next to the range, so a filtered view is a shareable link. */
function useFilters() {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const params = React.useMemo(() => new URLSearchParams(search), [search]);
  const get = (k: FilterKey) => params.get(k) ?? "";
  const hrefWith = React.useCallback(
    (next: Partial<Record<FilterKey, string | null>>) => {
      const p = new URLSearchParams(search);
      for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
      // Any filter change goes back to page one.
      if (!("page" in next)) p.delete("page");
      const q = p.toString();
      return `${location}${q ? `?${q}` : ""}`;
    },
    [search, location],
  );
  const set = React.useCallback((next: Partial<Record<FilterKey, string | null>>) => navigate(hrefWith(next), { replace: true }), [navigate, hrefWith]);
  return { get, set, hrefWith };
}

export const place = (r: { homeCity: string | null; homeState: string | null }) => [r.homeCity, r.homeState].filter(Boolean).join(", ");

export default function Customers() {
  const { get, set, hrefWith } = useFilters();
  const [range] = useRange();
  const href = useCcHref();
  const [, navigate] = useLocation();
  const filters = { q: get("q"), type: get("type"), plan: get("plan"), source: get("source"), inRange: get("inRange"), sort: get("sort"), page: get("page") };
  const [sourceBy, setSourceBy] = React.useState<"source" | "campaign">("source");
  const q = useCc<CustomersResponse>("/api/admin/cc/customers", filters);

  // Debounced search box that writes to the URL.
  const [text, setText] = React.useState(filters.q);
  React.useEffect(() => setText(filters.q), [filters.q]);
  React.useEffect(() => {
    if (text.trim() === filters.q) return;
    const t = setTimeout(() => set({ q: text.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const csvQs = new URLSearchParams(range.qs);
  for (const [k, v] of Object.entries(filters)) if (v && k !== "page") csvQs.set(k, v);
  const csvHref = `/api/admin/cc/customers.csv?${csvQs.toString()}`;

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <LoadingGrid cards={6} />;
  const d = q.data;
  const open = (id: number) => navigate(href(`${CC}/customers/${id}`));

  const columns: Column<CustomerRow>[] = [
    {
      key: "name",
      header: "Customer",
      cell: (r) => (
        <div className="flex min-w-[12rem] items-center gap-2.5">
          <Avatar name={r.name} />
          <div className="min-w-0">
            <Link href={href(`${CC}/customers/${r.id}`)} className="block truncate font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
              {r.name}
            </Link>
            <p className="truncate text-xs text-muted">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      cell: (r) => (
        <div className="flex flex-nowrap items-center gap-1">
          <Pill tone={TYPE_TONE[r.accountType]}>{TYPE_SHORT[r.accountType] ?? r.accountType}</Pill>
          {r.demo && <Pill>Demo</Pill>}
          {r.isAdmin && <Pill tone="board">Admin</Pill>}
        </div>
      ),
    },
    { key: "plan", header: "Plan", cell: (r) => <Pill tone={r.paid ? "grass" : "neutral"}>{r.planLabel}</Pill> },
    { key: "business", header: "Business", cell: (r) => <span className="block max-w-[12rem] truncate text-muted">{r.businessName ?? "—"}</span>, hideSm: true },
    {
      key: "home",
      header: "Home area",
      cell: (r) => (
        <span className="whitespace-nowrap text-muted">
          {place(r) || "—"}
          {r.locationSource && <span className="ml-1 text-[0.625rem] uppercase tracking-wider text-faint">{r.locationSource}</span>}
        </span>
      ),
    },
    {
      key: "source",
      header: "Source",
      hideSm: true,
      cell: (r) => (
        <span className="block max-w-[10rem] truncate text-xs text-muted" title={sourceLabel(r) ?? "Direct / unknown"}>
          {r.signupSource ?? <span className="text-faint">—</span>}
        </span>
      ),
    },
    { key: "joined", header: "Joined", align: "right", cell: (r) => <span className="whitespace-nowrap text-xs" title={new Date(r.createdAt).toLocaleString()}>{shortDate(r.createdAt)}</span> },
    { key: "active", header: "Last active", align: "right", cell: (r) => <span className="whitespace-nowrap text-xs">{ago(r.lastActiveAt)}</span> },
    { key: "setups", header: "Setups", align: "right", cell: (r) => r.counts.recommendations },
    { key: "rackets", header: "Rackets", align: "right", cell: (r) => r.counts.rackets },
    { key: "bookings", header: "Bookings", align: "right", cell: (r) => (r.accountType === "stringer" ? `${r.counts.bookingsReceived} in` : r.counts.bookingsMade) },
    {
      key: "flags",
      header: <span className="sr-only">Flags</span>,
      cell: (r) => (
        <span className="flex items-center gap-1 text-faint">
          {!r.hasPassword && <KeyRound className="size-3.5" aria-label="No password set" />}
          {r.unsubscribed && <MailX className="size-3.5 text-brand" aria-label="Unsubscribed" />}
        </span>
      ),
    },
  ];

  const typeHref = (t: string) => hrefWith({ type: filters.type === t ? null : t });

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Customers"
        description={<>Every signup · {d.range.label.toLowerCase()} vs the period before.</>}
        actions={
          <a
            href={csvHref}
            download
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-xs font-semibold text-ink ring-1 ring-line/70 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60"
          >
            <Download className="size-3.5" aria-hidden /> Export CSV
          </a>
        }
      />

      <Scoreboard
        items={[
          { label: "Accounts", value: fmt(d.totals.all) },
          { label: "New in range", value: fmt(d.totals.inRange) },
          { label: "Paying plan", value: fmt(d.totals.paid) },
          { label: "Home area set", value: fmt(d.totals.withLocation) },
          { label: "News opt-in", value: fmt(d.totals.marketingOptIn) },
          { label: "Activated", value: fmt(d.totals.activated) },
        ]}
      />

      <ScoreGrid className="lg:grid-cols-3 xl:grid-cols-6">
        <ScoreCard m={d.all} href={hrefWith({ type: null })} className={cn(!filters.type && "ring-2 ring-ink/30")} />
        {d.types.map((t) => (
          <ScoreCard key={t.type} m={{ ...t.metric, label: t.label }} href={typeHref(t.type)} className={cn(filters.type === t.type && "ring-2 ring-ink/30")} />
        ))}
      </ScoreGrid>

      <Panel title="Signups by type" subtitle={`New accounts per ${d.range.bucket}, ${d.range.label.toLowerCase()}`}>
        {d.totals.inRange ? (
          <TrendChart
            data={d.signupsByType}
            kind="bar"
            stacked
            legend
            bucket={d.range.bucket}
            height={200}
            series={d.types.map((t) => ({ key: t.type, label: TYPE_SHORT[t.type], color: TYPE_COLOR[t.type] }))}
          />
        ) : (
          <p className="py-8 text-center text-sm text-muted">No signups in this range.</p>
        )}
      </Panel>

      <Panel
        title="Signups by source"
        subtitle={`First-touch UTM · signups and activated, ${d.range.label.toLowerCase()} and all time · ${fmt(d.totals.withSource)} of ${fmt(d.totals.all)} accounts have a source`}
        action={
          <div role="radiogroup" aria-label="Group by" className="flex gap-0.5 rounded-lg bg-surface-2 p-0.5 ring-1 ring-line/70">
            {(["source", "campaign"] as const).map((k) => (
              <button
                key={k}
                role="radio"
                aria-checked={sourceBy === k}
                onClick={() => setSourceBy(k)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  sourceBy === k ? "bg-board text-board-ink shadow-sm" : "text-muted hover:text-ink",
                )}
              >
                {k === "source" ? "Source" : "Campaign"}
              </button>
            ))}
          </div>
        }
      >
        <Table
          rows={sourceBy === "source" ? d.bySource : d.byCampaign}
          rowKey={(x) => x.key}
          onRowClick={(x) => set({ source: filters.source === (x.source ?? "none") ? null : x.source ?? "none" })}
          empty="No accounts yet."
          columns={[
            {
              key: "label",
              header: sourceBy === "source" ? "Source" : "Source / medium / campaign",
              cell: (x) => (
                <span className={cn("block max-w-[16rem] truncate font-medium", !x.source && !x.medium && !x.campaign && "text-muted", filters.source && filters.source === (x.source ?? "none") && "underline")} title={x.label}>
                  {x.label}
                </span>
              ),
            },
            { key: "in", header: "Signups", align: "right", cell: (x) => fmt(x.inRange) },
            { key: "act", header: "Activated", align: "right", cell: (x) => fmt(x.activatedInRange) },
            { key: "rate", header: "Rate", align: "right", cell: (x) => (x.inRange ? fmt((x.activatedInRange / x.inRange) * 100, "pct") : <span className="text-faint">—</span>) },
            { key: "all", header: "All time", align: "right", hideSm: true, cell: (x) => fmt(x.total) },
            { key: "allAct", header: "Activated, all time", align: "right", hideSm: true, cell: (x) => fmt(x.activatedTotal) },
          ]}
        />
        <p className="mt-3 text-xs text-muted">Activated = saved a racket and has reminders on. Click a row to filter the list below.</p>
      </Panel>

      <Panel bodyClassName="p-0">
        <div className="space-y-2.5 border-b border-line/70 p-3 sm:p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search customers</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
              <input
                type="search"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Search name, email, city or business"
                className="h-9 w-full rounded-lg bg-surface-2 pl-8 pr-3 text-sm text-ink ring-1 ring-line/70 placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-brand/50"
              />
            </label>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <label className="min-w-0">
                <span className="sr-only">Plan</span>
                <select
                  value={filters.plan}
                  onChange={(e) => set({ plan: e.target.value || null })}
                  className="h-9 w-full rounded-lg bg-surface-2 px-2 text-sm text-ink ring-1 ring-line/70 focus:outline-none focus:ring-2 focus:ring-brand/50"
                >
                  <option value="">Any plan</option>
                  <option value="free">Free</option>
                  <option value="paid">Paid</option>
                  {d.plans.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label} ({p.total})
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0">
                <span className="sr-only">Sort</span>
                <select
                  value={filters.sort || "newest"}
                  onChange={(e) => set({ sort: e.target.value === "newest" ? null : e.target.value })}
                  className="h-9 w-full rounded-lg bg-surface-2 px-2 text-sm text-ink ring-1 ring-line/70 focus:outline-none focus:ring-2 focus:ring-brand/50"
                >
                  {SORT_OPTIONS.map((o) => (
                    <option key={o.v} value={o.v}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="radiogroup" aria-label="Account type" className="flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-surface-2 p-0.5 ring-1 ring-line/70 scrollbar-none">
              {TYPE_OPTIONS.map((o) => (
                <button
                  key={o.v}
                  role="radio"
                  aria-checked={filters.type === o.v}
                  onClick={() => set({ type: o.v || null })}
                  className={cn(
                    "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                    filters.type === o.v ? "bg-board text-board-ink shadow-sm" : "text-muted hover:text-ink",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
              <input
                type="checkbox"
                checked={filters.inRange === "1"}
                onChange={(e) => set({ inRange: e.target.checked ? "1" : null })}
                className="size-4 rounded accent-brand"
              />
              New in range only
            </label>
          </div>
          {filters.source && (
            <button
              type="button"
              onClick={() => set({ source: null })}
              className="inline-flex items-center gap-1 rounded-md bg-board px-2 py-1 text-xs font-semibold text-board-ink"
              aria-label="Clear source filter"
            >
              Source: {filters.source === "none" ? "direct / unknown" : filters.source} ×
            </button>
          )}
          <p className="score text-[0.6875rem] text-faint" aria-live="polite">
            {fmt(d.matched)} {d.matched === 1 ? "account" : "accounts"}
            {q.isFetching && " · updating…"}
          </p>
        </div>

        {/* Desktop: dense table. */}
        <div className="hidden px-4 sm:block">
          <Table rows={d.rows} columns={columns} rowKey={(r) => r.id} onRowClick={(r) => open(r.id)} empty="No accounts match these filters." />
        </div>

        {/* Phones: compact cards. */}
        <ul className="divide-y divide-line/60 sm:hidden">
          {d.rows.map((r) => (
            <li key={r.id}>
              <Link href={href(`${CC}/customers/${r.id}`)} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface-2">
                <Avatar name={r.name} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">{r.name}</span>
                    {r.demo && <Pill className="px-1 py-0 text-[0.5625rem]">Demo</Pill>}
                  </span>
                  <span className="block truncate text-xs text-muted">{r.businessName ?? r.email}</span>
                  <span className="block truncate text-[0.6875rem] text-faint">{place(r) || "No home area"} · active {ago(r.lastActiveAt)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <Pill tone={TYPE_TONE[r.accountType]}>{TYPE_SHORT[r.accountType]}</Pill>
                  <span className={cn("text-[0.6875rem] font-semibold", r.paid ? "text-grass" : "text-faint")}>{r.planLabel}</span>
                </span>
              </Link>
            </li>
          ))}
          {!d.rows.length && <li className="px-4 py-8 text-center text-sm text-muted">No accounts match these filters.</li>}
        </ul>

        {d.pages > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-between gap-2 border-t border-line/70 px-3 py-2.5 sm:px-4">
            <PageLink to={d.page > 1 ? hrefWith({ page: String(d.page - 1) }) : null} label="Previous page">
              <ChevronLeft className="size-4" aria-hidden /> Prev
            </PageLink>
            <span className="score text-xs text-muted">
              Page {d.page} of {d.pages}
            </span>
            <PageLink to={d.page < d.pages ? hrefWith({ page: String(d.page + 1) }) : null} label="Next page">
              Next <ChevronRight className="size-4" aria-hidden />
            </PageLink>
          </nav>
        )}
      </Panel>
    </div>
  );
}

function PageLink({ to, label, children }: { to: string | null; label: string; children: React.ReactNode }) {
  const cls = "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ring-1 ring-line/70";
  if (!to)
    return (
      <span className={cn(cls, "text-faint opacity-60")} aria-disabled="true">
        {children}
      </span>
    );
  return (
    <Link href={to} aria-label={label} className={cn(cls, "bg-surface-2 text-ink hover:bg-surface")}>
      {children}
    </Link>
  );
}

export function Avatar({ name, size = "sm" }: { name: string; size?: "sm" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-board font-semibold text-board-ink",
        size === "lg" ? "size-12 text-lg sm:size-14 sm:text-xl" : "size-8 text-xs",
      )}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "2-digit" });
export const shortDate = (iso: string) => dateFmt.format(new Date(iso));
