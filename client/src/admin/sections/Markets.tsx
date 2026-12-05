import * as React from "react";
import { ArrowDown, ArrowUp, Download, Phone, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmt, useCc, type Metric, type RangeInfo } from "../lib";
import { Delta, ErrorNote, Hint, LoadingGrid, Panel, Pill, ScoreCard, ScoreGrid, SectionHeader, Table, type Column } from "../ui";
import { USMap, type MapCity, type MapState } from "../USMap";
import { useQuery } from "@tanstack/react-query";

type Level = "state" | "city" | "zip";
type MetricKey = "players" | "shops" | "bookings" | "searches" | "gap";

interface Area {
  key: string;
  label: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  fips?: string | null;
  lat?: number | null;
  lng?: number | null;
  players: number;
  newPlayers: number;
  newPlayersPrev: number;
  growth: number | null;
  shops: number;
  bookings: number;
  bookingsPrev: number;
  searches: number;
  searchesPrev: number;
  signups: number;
  paying: number;
  playersPerShop: number | null;
  bookingsPerShop: number | null;
  bookingRate: number | null;
  gapPlayers?: number;
}
interface Gap {
  key: string;
  city: string;
  state: string;
  players: number;
  newPlayers: number;
  searches: number;
  demand: number;
  nearestShop: { city: string; state: string; miles: number } | null;
}
interface Growing {
  key: string;
  label: string;
  state: string | null;
  players: number;
  newPlayers: number;
  newPlayersPrev: number;
  growth: number | null;
}
interface MarketsData {
  range: RangeInfo;
  level: Level;
  totals: Record<"players" | "newPlayers" | "newPlayersPrev" | "shops" | "bookings" | "bookingsPrev" | "searches" | "searchesPrev" | "signups" | "paying", number>;
  coverage: { playersCovered: number; playersWithCity: number; playersLocated: number; playersUncovered: number; pctCovered: number; pctLocated: number };
  cards: Metric[];
  areas: Area[];
  unknown: Area;
  states: Area[];
  cities: Area[];
  gaps: Gap[];
  growing: Growing[];
}

const METRICS: Array<{ key: MetricKey; label: string; short: string }> = [
  { key: "players", label: "Players", short: "Players" },
  { key: "shops", label: "Shops", short: "Shops" },
  { key: "bookings", label: "Bookings", short: "Bookings" },
  { key: "searches", label: "Searches", short: "Searches" },
  { key: "gap", label: "Players without a shop", short: "Gap" },
];
const LEVELS: Array<{ key: Level; label: string }> = [
  { key: "state", label: "State" },
  { key: "city", label: "City" },
  { key: "zip", label: "ZIP" },
];

const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const valueOf = (a: Area, m: MetricKey) => (m === "gap" ? a.gapPlayers ?? 0 : a[m]);
const tipFor = (a: Area) =>
  [
    plural(a.players, "player"),
    plural(a.shops, "shop"),
    plural(a.bookings, "booking"),
    plural(a.searches, "search", "searches"),
    a.gapPlayers ? `${fmt(a.gapPlayers)} without a local shop` : null,
  ].filter((x): x is string => !!x);

/** Small scoreboard-style segmented control (radio group). */
function Segments<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<{ key: T; label: string }>; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-full overflow-x-auto rounded-lg bg-surface-2 p-0.5 ring-1 ring-line/70 scrollbar-none">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
            value === o.key ? "bg-board text-board-ink shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type SortKey = "label" | "players" | "newPlayers" | "growth" | "shops" | "bookings" | "searches" | "playersPerShop";

export default function Markets() {
  const [metricKey, setMetricKey] = React.useState<MetricKey>("players");
  const [level, setLevel] = React.useState<Level>("city");
  const [stateFilter, setStateFilter] = React.useState<string | null>(null);
  const [sort, setSort] = React.useState<{ key: SortKey; dir: 1 | -1 }>({ key: "players", dir: -1 });
  const q = useCc<MarketsData>("/api/admin/cc/markets", { level });

  if (q.error) return <ErrorNote error={q.error} />;
  // `states` missing means a server older than this page; wait rather than crash.
  if (!q.data?.states) return <LoadingGrid cards={5} />;
  const d = q.data;
  const metricDef = METRICS.find((m) => m.key === metricKey)!;
  const tone = metricKey === "gap" ? "brand" : "grass";
  const stateName = stateFilter ? d.states.find((s) => s.state === stateFilter)?.label ?? stateFilter : null;

  const mapStates: MapState[] = d.states
    .filter((s) => s.fips && s.state)
    .map((s) => ({ fips: s.fips!, state: s.state!, label: s.label, value: valueOf(s, metricKey), tip: tipFor(s) }));
  const mapCities: MapCity[] = d.cities
    .filter((c) => c.lat != null && c.lng != null && c.state)
    .map((c) => ({ key: c.key, label: c.label, state: c.state!, lat: c.lat!, lng: c.lng!, value: valueOf(c, metricKey), tip: tipFor(c) }));

  const inState = <T extends { state: string | null }>(rows: T[]) => (stateFilter ? rows.filter((r) => r.state === stateFilter) : rows);
  const gaps = inState(d.gaps);
  const growing = inState(d.growing);
  const sorted = [...inState(d.areas)].sort((a, b) => {
    const av = a[sort.key];
    const bv = b[sort.key];
    if (sort.key === "label") return String(av).localeCompare(String(bv)) * sort.dir;
    return (((av as number | null) ?? -Infinity) - ((bv as number | null) ?? -Infinity)) * sort.dir || a.label.localeCompare(b.label);
  });

  const head = (key: SortKey, label: string, align: "left" | "right" = "right") => (
    <button
      type="button"
      onClick={() => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "label" ? 1 : -1 }))}
      className={cn("inline-flex items-center gap-0.5 uppercase hover:text-ink", align === "right" && "flex-row-reverse", sort.key === key && "text-ink")}
      aria-label={`Sort by ${label}`}
    >
      {label}
      {sort.key === key && (sort.dir === 1 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
    </button>
  );
  const columns: Column<Area>[] = [
    {
      key: "label",
      header: head("label", level === "state" ? "State" : level === "city" ? "City" : "ZIP", "left"),
      cell: (a) => (
        <span className="block max-w-[11rem] truncate font-medium sm:max-w-[16rem]" title={a.label}>
          {a.label}
        </span>
      ),
    },
    { key: "players", header: head("players", "Players"), align: "right", cell: (a) => fmt(a.players) },
    { key: "new", header: head("newPlayers", "New"), align: "right", cell: (a) => fmt(a.newPlayers) },
    {
      key: "growth",
      header: head("growth", "Growth"),
      align: "right",
      hideSm: true,
      cell: (a) => (a.newPlayers || a.newPlayersPrev ? <Delta change={a.growth} /> : <span className="text-faint">—</span>),
    },
    { key: "shops", header: head("shops", "Shops"), align: "right", cell: (a) => (a.shops ? fmt(a.shops) : <span className="text-brand">0</span>) },
    { key: "bookings", header: head("bookings", "Bookings"), align: "right", cell: (a) => fmt(a.bookings) },
    { key: "searches", header: head("searches", "Searches"), align: "right", cell: (a) => fmt(a.searches) },
    { key: "pps", header: head("playersPerShop", "Plyr/shop"), align: "right", hideSm: true, cell: (a) => (a.playersPerShop == null ? "—" : a.playersPerShop.toFixed(1)) },
  ];

  const noData = d.totals.players === 0 && d.totals.shops === 0 && d.totals.searches === 0;

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Markets"
        description={<>Where players are, where shops are, and where to open next · {d.range.label.toLowerCase()} vs the period before. City-level only.</>}
      />

      <ScoreGrid className="lg:grid-cols-5">
        {d.cards.map((m) => (
          <ScoreCard key={m.key} m={m} invert={m.key === "uncovered"} />
        ))}
      </ScoreGrid>

      <Panel
        title="Map"
        subtitle={`${metricDef.label} by state, cities as dots`}
        action={
          stateFilter && (
            <button
              type="button"
              onClick={() => setStateFilter(null)}
              className="inline-flex items-center gap-1 rounded-md bg-board px-2 py-1 text-xs font-semibold text-board-ink"
              aria-label={`Clear ${stateName} filter`}
            >
              {stateName} <X className="size-3" aria-hidden />
            </button>
          )
        }
      >
        <div className="mb-3">
          <Segments value={metricKey} onChange={setMetricKey} options={METRICS.map((m) => ({ key: m.key, label: m.short }))} label="Map metric" />
        </div>
        {noData ? (
          <p className="py-10 text-center text-sm text-muted">No located players, shops or searches yet. They appear here as people set a home area or search for a stringer.</p>
        ) : (
          <USMap states={mapStates} cities={mapCities} tone={tone} metricLabel={metricDef.label} selected={stateFilter} onSelect={setStateFilter} />
        )}
        <div className="mt-3">
          <Hint>
            {fmt(d.coverage.pctLocated, "pct")} of players have a home area ({fmt(d.coverage.playersLocated)} of {fmt(d.totals.players)}). Areas come from
            what players type or search, never GPS.
          </Hint>
        </div>
      </Panel>

      <div className="grid gap-3 lg:grid-cols-5">
        <Panel
          title="Players but no shop yet"
          subtitle="Cities to call a stringer in, by players + searches"
          className="lg:col-span-3"
          action={<Phone className="size-3.5 text-muted" aria-hidden />}
        >
          <Table
            rows={gaps.slice(0, 15)}
            rowKey={(g) => g.key}
            empty={stateFilter ? `No gaps in ${stateName}.` : "No gaps: every city with players has a shop."}
            columns={[
              {
                key: "city",
                header: "City",
                cell: (g) => (
                  <span className="whitespace-nowrap font-medium">
                    {g.city}, <span className="text-muted">{g.state}</span>
                  </span>
                ),
              },
              { key: "players", header: "Players", align: "right", cell: (g) => fmt(g.players) },
              { key: "searches", header: "Searches", align: "right", cell: (g) => fmt(g.searches) },
              {
                key: "nearest",
                header: "Nearest shop",
                hideSm: true,
                cell: (g) =>
                  g.nearestShop ? (
                    <span className="whitespace-nowrap text-muted">
                      {g.nearestShop.city}, {g.nearestShop.state} <span className="score text-faint">· {fmt(g.nearestShop.miles)} mi</span>
                    </span>
                  ) : (
                    <span className="text-faint">None yet</span>
                  ),
              },
            ]}
          />
        </Panel>

        <Panel title="Fastest growing" subtitle={`New players by ${level}, at least 3 this period`} className="lg:col-span-2" bodyClassName="p-0">
          {growing.length ? (
            <ul className="divide-y divide-line/60">
              {growing.map((g) => (
                <li key={g.key} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{g.label}</span>
                    <span className="score block text-[0.6875rem] text-faint">
                      {fmt(g.newPlayers)} new · prev {fmt(g.newPlayersPrev)} · {fmt(g.players)} total
                    </span>
                  </span>
                  <Delta change={g.growth} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-8 text-center text-sm text-muted">Nothing growing fast enough to call yet.</p>
          )}
        </Panel>
      </div>

      <Panel
        title="Breakdown"
        subtitle={stateFilter ? `In ${stateName}` : "All areas"}
        action={<Segments value={level} onChange={setLevel} options={LEVELS} label="Area level" />}
      >
        <Table rows={sorted} columns={columns} rowKey={(a) => a.key} empty={stateFilter ? `Nothing in ${stateName} yet.` : "No located data yet."} />
        {(d.unknown.players > 0 || d.unknown.searches > 0 || d.unknown.shops > 0) && !stateFilter && (
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <Pill>Unknown {level}</Pill>
            {plural(d.unknown.players, "player")} · {plural(d.unknown.shops, "shop")} · {plural(d.unknown.bookings, "booking")} ·{" "}
            {plural(d.unknown.searches, "search", "searches")}
          </p>
        )}
      </Panel>

      <InvitedStringers />
    </div>
  );
}

interface InvitedRow {
  key: string;
  placeId: string | null;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  invites: number;
  players: number;
  signedOut: number;
  opens: number;
  accepted: boolean;
  acceptedAt: string | null;
  shop: { name: string; slug: string } | null;
  lastInvitedAt: string | null;
}
interface InvitedResponse {
  totals: { stringers: number; invites: number; opens: number; accepted: number };
  rows: InvitedRow[];
}

/** Stringers players asked to join, most-invited first. Counts only: nothing about who invited. */
export function InvitedStringers() {
  const q = useQuery<InvitedResponse>({ queryKey: ["/api/admin/cc/invited-stringers"] });
  const [showAccepted, setShowAccepted] = React.useState(false);
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data;
  const rows = d ? (showAccepted ? d.rows : d.rows.filter((r) => !r.accepted)) : [];
  return (
    <Panel
      title="Invited stringers"
      subtitle={
        d
          ? `${fmt(d.totals.stringers)} stringers · ${fmt(d.totals.invites)} invites · ${fmt(d.totals.opens)} opens · ${fmt(d.totals.accepted)} joined`
          : "Loading…"
      }
      action={
        <a
          href="/api/admin/cc/invited-stringers.csv"
          download
          className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 text-xs font-semibold text-ink ring-1 ring-line/70 hover:bg-surface"
        >
          <Download className="size-3.5" aria-hidden /> CSV
        </a>
      }
    >
      <label className="mb-3 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
        <input type="checkbox" checked={showAccepted} onChange={(e) => setShowAccepted(e.target.checked)} className="size-4 rounded accent-brand" />
        Show stringers who already joined
      </label>
      <Table
        rows={rows}
        rowKey={(r) => r.key}
        empty={d?.rows.length ? "Every invited stringer has joined." : "No invites yet. They appear here when players invite their stringer."}
        columns={[
          {
            key: "name",
            header: "Stringer",
            cell: (r) => (
              <span className="block min-w-[10rem] max-w-[18rem]">
                <span className="block truncate font-medium" title={r.name}>
                  {r.name}
                </span>
                {r.address && (
                  <span className="block truncate text-xs text-muted" title={r.address}>
                    {r.address}
                  </span>
                )}
              </span>
            ),
          },
          {
            key: "where",
            header: "City",
            cell: (r) => <span className="whitespace-nowrap text-muted">{[r.city, r.state].filter(Boolean).join(", ") || "—"}</span>,
          },
          { key: "invites", header: "Invites", align: "right", cell: (r) => <span className="font-semibold">{fmt(r.invites)}</span> },
          { key: "players", header: "Players", align: "right", hideSm: true, cell: (r) => fmt(r.players) + (r.signedOut ? ` +${fmt(r.signedOut)}` : "") },
          { key: "opens", header: "Opens", align: "right", cell: (r) => fmt(r.opens) },
          {
            key: "accepted",
            header: "Joined",
            align: "right",
            cell: (r) => (r.accepted ? <Pill tone="grass">{r.shop ? r.shop.name : "Joined"}</Pill> : <span className="text-faint">No</span>),
          },
        ]}
      />
      <div className="mt-3">
        <Hint>Grouped by place. Players = signed-in players who invited them (+ signed-out invites). Who invited is never shown.</Hint>
      </div>
    </Panel>
  );
}
