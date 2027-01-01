import * as React from "react";
import { ArrowDown, ArrowUp, ChevronRight, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TrendChart } from "../charts";
import { fmt, useCc, type Format, type RangeInfo } from "../lib";
import { Panel, SectionHeader, segItem, segTrack } from "../ui";

interface Totals {
  visitors: number;
  visits: number;
  views: number;
  per: number | null;
  time: number | null;
  bounce: number | null;
}
interface Count {
  key: string;
  label?: string;
  visitors: number;
}
type SourceType = "direct" | "search" | "social" | "site" | "link";
interface SourceRow extends Count {
  type: SourceType;
  label: string;
  detail: string | null;
  setups: number;
  accounts: number;
  paid: number;
}
interface VisitorsData {
  range: RangeInfo;
  startedAt: string | null;
  compare: boolean;
  stopped: { hours: number; perDay: number } | null;
  live: { now: number; today: number; yesterday: number | null };
  totals: Totals;
  previous: Totals | null;
  series: Array<{ t: string; cur: Totals | null; prev: Totals | null }>;
  hourly: boolean;
  path: { visited: number; started: number; got: number; accounts: number; paid: number | null; direct: number; members: number };
  sources: SourceRow[];
  pages: { viewed: Count[]; landed: Count[]; left: Count[] };
  country: Count[];
  device: Count[];
  browser: Count[];
  leftOut: { bots: number; team: number };
}

type MetricKey = keyof Totals;
const METRICS: Array<{ key: MetricKey; label: string; format: Format; about: string }> = [
  { key: "visitors", label: "Visitors", format: "int", about: "People who came. Someone who comes back on another day counts again, because we don’t keep anything that could recognize them." },
  { key: "visits", label: "Visits", format: "int", about: "Times someone came. A new visit starts after 30 minutes away, or when they open a different tagged link." },
  { key: "views", label: "Page views", format: "int", about: "Pages opened, added up over every visit." },
  { key: "per", label: "Pages per visit", format: "one", about: "Page views divided by visits." },
  { key: "time", label: "Time on site", format: "secs", about: "Half the visits were longer than this and half shorter. Only counts while the page is on screen and in use." },
  { key: "bounce", label: "Left after one page", format: "pct", about: "Share of visits that saw one page and did nothing else. Lower is better." },
];

const SOURCE_TABS: Array<["all" | SourceType, string]> = [["all", "All"], ["search", "Search"], ["social", "Social"], ["site", "Sites"], ["link", "Our links"]];
const PAGE_TABS: Array<[keyof VisitorsData["pages"], string, string]> = [
  ["viewed", "Most seen", "How many people opened each one."],
  ["landed", "Landed on", "The page people arrived on."],
  ["left", "Left from", "The last page before they left."],
];
type WhoKey = "country" | "device" | "browser";
const WHO_TABS: Array<[WhoKey, string]> = [["country", "Country"], ["device", "Device"], ["browser", "Browser"]];
const DEVICE: Record<string, string> = { phone: "Phone", tablet: "Tablet", computer: "Computer" };

const countries = new Intl.DisplayNames(["en"], { type: "region" });
const whoLabel = (kind: WhoKey, key: string) => (kind === "country" ? (key ? countries.of(key) ?? key : "Not known") : kind === "device" ? DEVICE[key] ?? key : key);
const people = (n: number) => `${fmt(n)} ${n === 1 ? "person" : "people"}`;
const hour = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric" }).toLowerCase();
const WHEN: Partial<Record<RangeInfo["preset"], string>> = { today: "today", "7d": "in the last 7 days", "30d": "in the last 30 days", "90d": "in the last 90 days", "12m": "in the last 12 months", all: "since counting started" };

/** Change in words. Small counts show how many people, because 2 to 3 is not "up 50%". */
function Change({ k, cur, prev }: { k: MetricKey; cur: number | null; prev: number | null }) {
  const f = METRICS.find((m) => m.key === k)!.format;
  if (cur == null || prev == null) return <span className="text-[0.8125rem] text-muted">Nothing to compare yet</span>;
  const was = <span className="text-muted">was {fmt(prev, f)}</span>;
  const d = cur - prev;
  const count = f === "int";
  const size = k === "bounce" ? Math.abs(Math.round(cur) - Math.round(prev)) : count && prev < 30 ? Math.abs(d) : Math.round(Math.abs((d / (prev || 1)) * 100));
  // A share of nothing has no percentage.
  const same = fmt(cur, f) === fmt(prev, f) || (!size && prev > 0);
  if (same) return <span className="tabular text-[0.8125rem]">Same, {was}</span>;
  const good = k === "bounce" ? d < 0 : d > 0;
  const Icon = d > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="tabular flex flex-wrap items-center gap-x-1 text-[0.8125rem]">
      <span className={cn("inline-flex items-center gap-0.5 font-medium", good ? "text-grass" : "text-danger")}>
        <Icon className="size-3" aria-hidden />
        <span className="sr-only">{d > 0 ? "Up" : "Down"}</span>
        {!prev && !count ? "" : k === "bounce" ? `${size} pts` : count && prev < 30 ? fmt(size) : `${fmt(size)}%`}
      </span>
      {was}
    </span>
  );
}

function Seg<K extends string>({ label, options, value, onChange }: { label: string; options: Array<readonly [K, string, ...unknown[]]>; value: K; onChange: (k: K) => void }) {
  return (
    <div role="group" aria-label={label} className={cn(segTrack, "mb-3")}>
      {options.map(([k, text]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={segItem(value === k, "min-h-11 flex-1 px-2.5")}>
          {text}
        </button>
      ))}
    </div>
  );
}

interface Only {
  only: "source" | WhoKey;
  value: string;
  label: string;
}

/** Bars that filter the page when tapped. The first eight, then the rest on request. */
function Tappable({ rows, total, active, onPick, empty }: { rows: Array<Count & { label: string; sub?: string | null }>; total: number; active?: string; onPick?: (key: string, label: string) => void; empty: string }) {
  const [all, setAll] = React.useState(false);
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  const top = rows[0].visitors;
  const shown = all ? rows : rows.slice(0, 8);
  const inner = (r: (typeof rows)[number]) => (
    <>
      <span className={cn("absolute inset-y-[3px] left-0 rounded-lg", active === r.key ? "bg-ink/15" : "bg-ink/[0.07]")} style={{ width: `${(r.visitors / top) * 100}%` }} aria-hidden />
      <span className="relative min-w-0 flex-1 break-words py-1.5 leading-tight">
        {r.label}
        {r.sub && <span className="ml-1.5 text-xs text-muted">{r.sub}</span>}
      </span>
      <span className="tabular relative shrink-0 text-[0.8125rem] text-muted">{total ? (r.visitors / total < 0.01 ? "<1" : Math.round((r.visitors / total) * 100)) : 0}%</span>
      <span className="tabular relative shrink-0 font-semibold">{fmt(r.visitors)}</span>
    </>
  );
  const cls = "relative flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[0.9375rem]";
  return (
    <>
      <ul className="space-y-1">
        {shown.map((r) => (
          <li key={r.key}>
            {onPick ? (
              <button type="button" aria-pressed={active === r.key} onClick={() => onPick(r.key, r.label)} className={cn(cls, "hover:bg-surface-2")}>
                {inner(r)}
              </button>
            ) : (
              <div className={cls}>{inner(r)}</div>
            )}
          </li>
        ))}
      </ul>
      {rows.length > 8 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-1 min-h-11 px-2.5 text-sm font-medium underline underline-offset-4">
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </>
  );
}

/** Visited → setup → account → paid, with how many stopped between each step. */
function Path({ d, only }: { d: VisitorsData; only: Only | null }) {
  const p = d.path;
  const steps: Array<[string, number]> = [["Visited", p.visited], ["Started the string setup", p.started], ["Got their strings", p.got], ["Made an account", p.accounts]];
  if (p.paid != null) steps.push(["Paid for a plan", p.paid]);
  if (!p.visited) return <p className="py-6 text-center text-sm text-muted">Nobody to follow in these dates yet.</p>;
  const lost = steps.slice(1).map(([, n], i) => Math.max(0, steps[i][1] - n));
  // Paying usually comes days later, so "biggest drop" only looks at the steps before it, and only when enough people reached them.
  const rate = lost.slice(0, 3).map((n, i) => (steps[i][1] >= 20 ? n / steps[i][1] : 0));
  const worst = Math.max(...rate) > 0 ? rate.indexOf(Math.max(...rate)) : -1;
  return (
    <>
      <ol>
        {steps.map(([label, n], i) => (
          <React.Fragment key={label}>
            {i > 0 && (
              <li className={cn("tabular px-3 py-1.5 text-sm", i - 1 === worst ? "font-semibold" : "text-muted")}>
                {i - 1 === worst && <span className="mr-2 inline-block size-2 rounded-full bg-[rgb(var(--mark))]" aria-hidden />}
                {fmt(lost[i - 1])} stopped here{steps[i - 1][1] > 0 && ` (${Math.round((lost[i - 1] / steps[i - 1][1]) * 100)}%)`}
                {i - 1 === worst && ". The biggest drop."}
              </li>
            )}
            <li className="relative flex min-h-12 items-center gap-3 overflow-hidden rounded-xl px-3">
              {n > 0 && <span className="absolute inset-y-0 left-0 rounded-xl bg-ink/10" style={{ width: `${Math.min(100, Math.max(1.5, (n / p.visited) * 100))}%` }} aria-hidden />}
              <span className="relative min-w-0 flex-1 font-medium">{label}</span>
              <span className="tabular relative text-[1.0625rem] font-bold">{fmt(n)}</span>
            </li>
          </React.Fragment>
        ))}
      </ol>
      <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted">
        {[
          p.members > 0 && `${people(p.members)} who already had an account and logged in ${p.members === 1 ? "is" : "are"} left out of this path.`,
          p.direct > 0 && `${fmt(p.direct)} more made an account without getting a string setup first.`,
          only && only.only !== "source" && `Paid can’t be split by ${only.only}, because accounts don’t record it.`,
          p.accounts < 20 && "With so few accounts, one person moves the last steps a lot.",
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
    </>
  );
}

const Links = ({ rows, active, onPick }: { rows: SourceRow[]; active?: string; onPick: (key: string, label: string) => void }) =>
  rows.length ? (
    <>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.key} className="pb-3 pt-1">
            <button type="button" aria-pressed={active === r.key} onClick={() => onPick(r.key, r.label)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left">
              <span className="min-w-0 break-words font-semibold">
                {r.label}
                {r.detail && <span className="ml-1.5 text-xs font-normal text-muted">{r.detail}</span>}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
            </button>
            <dl className="grid grid-cols-4 gap-2">
              {([["Visitors", r.visitors], ["Setups", r.setups], ["Accounts", r.accounts], ["Paid", r.paid]] as const).map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[0.8125rem] text-muted">{k}</dt>
                  <dd className="tabular font-semibold">{fmt(v)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <p className="text-[0.8125rem] leading-relaxed text-muted">Links you share with a utm_ tag on the end. Give each ad or post its own utm_campaign and it gets its own row.</p>
    </>
  ) : (
    <p className="py-6 text-sm leading-relaxed text-muted">Nobody came through a tagged link in these dates. Add ?utm_source=instagram&amp;utm_campaign=my-ad to a 10is.app link and it shows up here.</p>
  );

function About({ dayStart }: { dayStart: string }) {
  const items = [
    ["What is left out", "Known bots, and programs that say they aren’t a person’s browser. A bot that hides well can still slip in. Your own visits are out too: while you’re logged in as admin, and later on any phone or computer where you’ve logged in as admin. If you clear that browser’s data, log in once more."],
    ["What we keep about people", "No cookies, names or IP addresses. Each visitor gets a scrambled code for one day, and the key that made it is deleted about an hour after the day ends. After that, nobody can be followed from one day to the next. A new account remembers only its kind of source, the day, and whether it got a string setup first."],
    ["When a day starts", `At midnight UTC, which is ${dayStart} where you are now. The rest of Admin works the same way, so the numbers match.`],
    ["How sure these numbers are", "They’re close, not perfect. Some people block all counting, two people with the same phone on the same wifi can look like one, and someone who switches from wifi to mobile data can look like two. Country comes from the time zone on their phone, so a traveler can show up in the wrong place."],
  ];
  return (
    <Panel title="How this is counted">
      <div className="divide-y divide-line border-t border-line">
        {items.map(([q, a]) => (
          <details key={q} className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
              {q}
              <Plus className="size-4 shrink-0 text-muted transition-transform group-open:rotate-45" aria-hidden />
            </summary>
            <p className="max-w-[62ch] pb-3 text-[0.9375rem] leading-relaxed text-muted">{a}</p>
          </details>
        ))}
      </div>
    </Panel>
  );
}

const Note = ({ title, children, alert }: { title: string; children: React.ReactNode; alert?: boolean }) => (
  <section role={alert ? "alert" : undefined} className="rounded-3xl bg-surface p-4 sm:p-5">
    <h2 className={cn("text-[1.0625rem] font-semibold leading-snug", alert && "text-danger")}>{title}</h2>
    <div className="mt-1 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted">{children}</div>
  </section>
);

/** Waiting: a skeleton, words after 5 seconds, and a way out after 25. */
function Waiting({ onRetry }: { onRetry: () => void }) {
  const [secs, setSecs] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (secs >= 25) return <Broken onRetry={() => (setSecs(0), onRetry())} />;
  return (
    <div>
      <SectionHeader title="Visitors" description={secs >= 5 ? "Still counting. This is taking longer than usual." : "Counting…"} />
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
        {METRICS.map((m) => (
          <div key={m.key} className="skeleton h-[6.5rem] rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
const Broken = ({ onRetry }: { onRetry: () => void }) => (
  <div>
    <SectionHeader title="Visitors" />
    <Note title="Couldn’t load the visitor numbers">
      <p>This is a problem with this page, and says nothing about how many people came. If the other Admin sections work, visits are probably still being counted.</p>
      <Button variant="ink" className="mt-4" onClick={onRetry}>
        Try again
      </Button>
    </Note>
  </div>
);

export default function Visitors() {
  const [only, setOnly] = React.useState<Only | null>(null);
  const [metric, setMetric] = React.useState<MetricKey>("visitors");
  const [src, setSrc] = React.useState<"all" | SourceType>("all");
  const [page, setPage] = React.useState<keyof VisitorsData["pages"]>("viewed");
  const [who, setWho] = React.useState<WhoKey>("country");
  const q = useCc<VisitorsData>("/api/admin/cc/visitors", only ? { only: only.only, value: only.value } : undefined, { refetchInterval: 60_000, staleTime: 15_000 });
  const retry = () => void q.refetch({ cancelRefetch: true });
  const d = q.data;
  if (!d) return q.error ? <Broken onRetry={retry} /> : <Waiting onRetry={retry} />;

  const dayStart = hour(`${d.range.from.slice(0, 10)}T00:00:00Z`);
  if (!d.startedAt)
    return (
      <div className="space-y-3">
        <SectionHeader title="Visitors" />
        <Note title="No visits counted yet">Counting starts with the first visit. To test it, open 10is.app on a phone that has never logged in as admin. It should show up here within a minute.</Note>
        <About dayStart={dayStart} />
      </div>
    );

  const t = d.totals;
  const today = d.range.preset === "today";
  const when = WHEN[d.range.preset] ?? "in these dates";
  const prev = d.previous?.visitors;
  const top = d.sources.find((s) => s.type !== "direct");
  const lead = [
    `${people(t.visitors)} came ${when}`,
    prev == null ? "" : t.visitors === prev ? `, the same as ${today ? "by this time yesterday" : "in the same stretch before"}` : `, ${fmt(Math.abs(t.visitors - prev))} ${t.visitors > prev ? "more" : "fewer"} than ${today ? "by this time yesterday" : "in the same stretch before"}`,
    ".",
    top && only?.only !== "source" ? ` The biggest known source was ${top.label}.` : "",
  ].join("");
  const m = METRICS.find((x) => x.key === metric)!;
  const pick = (kind: Only["only"]) => (value: string, label: string) => {
    setOnly(only?.only === kind && only.value === value ? null : { only: kind, value, label });
    window.scrollTo({ top: 0 });
  };
  const active = (kind: Only["only"]) => (only?.only === kind ? only.value : undefined);
  const pageTab = PAGE_TABS.find(([k]) => k === page)!;
  const shortOnData = !d.compare && d.range.preset !== "all" && Date.parse(d.startedAt) > Date.parse(d.range.prevFrom);

  return (
    <div className={cn("transition-opacity", q.isPlaceholderData && "opacity-50")} aria-busy={q.isPlaceholderData}>
      <div>
        <h1 className="display text-[2.125rem] leading-[1.1]">Visitors</h1>
        <p className="mt-1.5 max-w-2xl text-[0.9375rem] leading-snug text-muted">{lead}</p>
      </div>
      {only && (
        <button type="button" onClick={() => setOnly(null)} className="mt-4 inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-ink px-4 font-medium text-bg">
          <span className="truncate">Only {only.label}</span>
          <X className="size-4 shrink-0" aria-hidden />
          <span className="sr-only">Show everyone again</span>
        </button>
      )}

      <div className="mt-5 space-y-3">
        {q.error && <Note title="These numbers are a little old">Couldn’t refresh them just now. The page tries again every minute.</Note>}
        {d.stopped && (
          <Note alert title={`No visits for ${d.stopped.hours} hours`}>
            10IS usually gets about {fmt(d.stopped.perDay)} a day, so the counter may be broken. Don’t trust the latest numbers yet. Open 10is.app on a phone that has never logged in as admin: if it doesn’t show up here within a minute, tell Claude “visitor counting stopped”.
          </Note>
        )}
        {shortOnData && (
          <Note title={`Counting started ${new Date(d.startedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}>There aren’t enough earlier numbers to compare these dates with yet.</Note>
        )}

        {!only && (
          <dl className="grid max-w-xl grid-cols-3 gap-4 py-2">
            {[
              { label: "Here now", value: d.live.now as number | null, sub: "last 5 minutes" },
              { label: "Today", value: d.live.today, sub: "so far" },
              { label: "Yesterday", value: d.live.yesterday, sub: d.live.yesterday == null ? "not counted yet" : "by this time" },
            ].map((x, i) => (
              <div key={x.label}>
                <dt className="flex items-center gap-1.5 text-sm text-muted">
                  {i === 0 && <span className={cn("size-2 rounded-full", d.live.now ? "bg-ok" : "bg-faint")} aria-hidden />}
                  {x.label}
                </dt>
                <dd className="display tabular text-[1.75rem] leading-tight">{x.value == null ? "–" : fmt(x.value)}</dd>
                <dd className="text-[0.8125rem] leading-tight text-muted">{x.sub}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
          {METRICS.map((x) => (
            <button key={x.key} type="button" aria-pressed={metric === x.key} onClick={() => setMetric(x.key)} className={cn("flex min-w-0 flex-col rounded-3xl border-2 bg-surface p-3.5 text-left", metric === x.key ? "border-ink" : "border-transparent")}>
              <span className="text-sm leading-snug text-muted">{x.label}</span>
              <span className="display tabular text-[1.75rem] leading-tight">{t[x.key] == null ? "–" : fmt(t[x.key], x.format)}</span>
              {d.previous && <Change k={x.key} cur={t[x.key]} prev={d.previous[x.key]} />}
            </button>
          ))}
        </div>

        <Panel title={m.label} subtitle={m.about}>
          <TrendChart
            kind="line"
            height={220}
            legend
            format={m.format}
            bucket={d.range.bucket}
            categorical={d.hourly}
            data={d.series.map((x) => ({ t: d.hourly ? hour(x.t) : x.t.slice(0, 10), cur: x.cur ? x.cur[metric] : null, ...(d.compare ? { prev: x.prev?.[metric] ?? null } : {}) }))}
            series={[{ key: "cur", label: today ? "Today" : "These dates", color: "c1" }, ...(d.compare ? [{ key: "prev", label: today ? "Yesterday" : "Period before", color: "faint" as const, dashed: true }] : [])]}
          />
          {!d.hourly && (metric === "visitors" || metric === "visits" || metric === "views") && Date.parse(d.range.to) > Date.now() && (
            <p className="mt-2 text-[0.8125rem] text-muted">The last point isn’t finished yet, so the line can dip at the end.</p>
          )}
        </Panel>

        <Panel title="From visitor to paid" subtitle="Up to making an account, this is how far people got on the day they came. Paid counts those same accounts, even if they paid later.">
          <Path d={d} only={only} />
        </Panel>

        <Panel title="Where people come from" subtitle="Tap one to see only those people on the whole page.">
          <Seg label="Kind of source" options={SOURCE_TABS} value={src} onChange={setSrc} />
          {src === "link" ? (
            <Links rows={d.sources.filter((s) => s.type === "link")} active={active("source")} onPick={pick("source")} />
          ) : (
            <Tappable key={src} rows={d.sources.filter((s) => src === "all" || s.type === src).map((s) => ({ ...s, sub: s.detail }))} total={t.visitors} active={active("source")} onPick={pick("source")} empty="None in these dates." />
          )}
          {src === "all" && <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted">“Typed in or unknown” also covers links in texts and some apps, which don’t say where they came from.</p>}
        </Panel>

        <div className="grid items-start gap-3 lg:grid-cols-2">
          <Panel title="Pages" subtitle={pageTab[2]}>
            <Seg label="Which pages" options={PAGE_TABS} value={page} onChange={setPage} />
            <Tappable key={page} rows={d.pages[page].map((p) => ({ ...p, label: p.label ?? p.key }))} total={t.visitors} empty="None in these dates." />
          </Panel>
          <Panel title="Who they are" subtitle="Tap one to see only those people.">
            <Seg label="Split by" options={WHO_TABS} value={who} onChange={setWho} />
            <Tappable key={who} rows={d[who].map((x) => ({ ...x, label: whoLabel(who, x.key) }))} total={t.visitors} active={active(who)} onPick={pick(who)} empty="None in these dates." />
          </Panel>
        </div>

        <Note title="Left out of these numbers">
          {fmt(d.leftOut.bots)} bot {d.leftOut.bots === 1 ? "visit" : "visits"} and {fmt(d.leftOut.team)} of your own {when}.
        </Note>
        <About dayStart={dayStart} />
      </div>
    </div>
  );
}
