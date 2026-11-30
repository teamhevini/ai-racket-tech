import * as React from "react";
import { Link } from "wouter";
import { ArrowDownRight, ArrowUpRight, CalendarRange, Info, Minus } from "lucide-react";
import { RANGE_PRESETS, PRESET_LABEL, type RangePreset } from "@shared/admin-range";
import { cn } from "@/lib/utils";
import { fmt, fmtChange, useRange, useTokens, type Format, type Metric, type Point } from "./lib";

/**
 * The command centre's building blocks. Look: a tennis broadcast scoreboard —
 * dense panels, mono tabular numerals, small-caps labels, a ball-yellow "live" pip,
 * court green for up and Hevini red for down.
 */

// ─── Panels ─────────────────────────────────────────────────────────────────

export function Panel({
  title,
  subtitle,
  action,
  children,
  className,
  bodyClassName,
  id,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("cc-avoid-break min-w-0 rounded-xl bg-surface ring-1 ring-line/80", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 border-b border-line/70 px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-faint">{subtitle}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Page heading inside the shell: serif title, one-line description, right-side actions. */
export function SectionHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="display text-3xl leading-none sm:text-4xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="cc-noprint flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ─── Deltas and sparklines ──────────────────────────────────────────────────

/** % change chip. `invert` for metrics where down is good (churn, unsubscribes). */
export function Delta({ change, invert, className }: { change: number | null; invert?: boolean; className?: string }) {
  if (change == null)
    return <span className={cn("score rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold text-hard ring-1 ring-hard/30", className)}>NEW</span>;
  const flat = Math.abs(change) < 0.5;
  const good = flat ? null : invert ? change < 0 : change > 0;
  const Icon = flat ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "score inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold",
        good == null ? "bg-surface-2 text-muted" : good ? "bg-grass-soft text-grass" : "bg-brand-soft text-brand",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {fmtChange(change)}
    </span>
  );
}

export function Sparkline({
  points,
  tone = "grass",
  className,
  height = 36,
  fill = true,
}: {
  points: Point[];
  tone?: "grass" | "brand" | "hard" | "clay" | "muted" | "ball";
  className?: string;
  height?: number;
  fill?: boolean;
}) {
  const tokens = useTokens();
  const id = React.useId();
  if (!points.length) return <div className={className} style={{ height }} />;
  const W = 120;
  const H = height;
  const max = Math.max(...points.map((p) => p.v));
  const min = Math.min(0, ...points.map((p) => p.v));
  const span = max - min || 1;
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => H - 2 - ((v - min) / span) * (H - 4);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const color = tokens[tone];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("block w-full", className)} style={{ height }} aria-hidden>
      {fill && (
        <>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.28" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${d}L${x(points.length - 1)},${H}L${x(0)},${H}Z`} fill={`url(#${id})`} />
        </>
      )}
      <path d={d} fill="none" stroke={color} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(points.length - 1)} cy={y(points[points.length - 1].v)} r="2.2" fill={color} />
    </svg>
  );
}

// ─── Score cards ────────────────────────────────────────────────────────────

/**
 * Headline number with its change vs the previous period and a sparkline.
 * Optional href turns the whole card into a drill-down link.
 */
export function ScoreCard({ m, href, invert, className }: { m: Metric; href?: string; invert?: boolean; className?: string }) {
  const up = m.change == null ? true : invert ? m.change <= 0 : m.change >= 0;
  const body = (
    <>
      <p className="line-clamp-2 min-h-[1.75rem] text-[0.6875rem] font-semibold uppercase leading-[0.875rem] tracking-[0.12em] text-muted" title={m.hint}>
        {m.label}
      </p>
      <p className="score mt-1 text-[1.75rem] font-semibold leading-none sm:text-3xl">{fmt(m.value, m.format, { compact: true })}</p>
      <div className="mt-1.5 flex min-h-[1.25rem] flex-wrap items-center gap-x-1.5 gap-y-1">
        {m.prev != null && <Delta change={m.change} invert={invert} />}
        {m.prev != null && <span className="score truncate text-[0.6875rem] text-faint">vs {fmt(m.prev, m.format, { compact: true })}</span>}
      </div>
      {m.spark && <Sparkline points={m.spark} tone={up ? "grass" : "brand"} className="mt-2" height={32} />}
    </>
  );
  const cls = cn(
    "cc-avoid-break group block min-w-0 rounded-xl bg-surface p-3.5 ring-1 ring-line/80 transition-shadow sm:p-4",
    href && "hover:shadow-card hover:ring-line focus-visible:ring-2 focus-visible:ring-brand/60",
    className,
  );
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function ScoreGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4", className)}>{children}</div>;
}

/** The dark scoreboard strip: a row of live numbers on the board slab (a 3-up grid on phones). */
export function Scoreboard({ items, live, className }: { items: Array<{ label: string; value: React.ReactNode; sub?: React.ReactNode }>; live?: boolean; className?: string }) {
  const pip = (
    <span className="flex items-center gap-2 text-[0.625rem] font-bold uppercase tracking-[0.18em] text-board-muted">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-ball opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-ball" />
      </span>
      Live
    </span>
  );
  return (
    <div className={cn("cc-avoid-break overflow-hidden rounded-xl bg-board text-board-ink ring-1 ring-board-line", className)}>
      {live && <div className="border-b border-board-line px-3.5 py-2 sm:hidden">{pip}</div>}
      <div className="grid grid-cols-3 sm:flex sm:divide-x sm:divide-board-line">
        {live && <div className="hidden shrink-0 items-center px-3.5 sm:flex">{pip}</div>}
        {items.map((it) => (
          <div key={it.label} className="min-w-0 border-b border-r border-board-line px-3.5 py-2.5 sm:flex-1 sm:border-0">
            <p className="truncate text-[0.625rem] font-semibold uppercase tracking-[0.16em] text-board-muted">{it.label}</p>
            <p className="score mt-0.5 text-xl font-semibold leading-tight">{it.value}</p>
            {it.sub && <p className="score truncate text-[0.625rem] text-board-muted">{it.sub}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Lists and tables ───────────────────────────────────────────────────────

/** Horizontal bar list (top cities, plan mix…). Values share one scale. */
export function BarList({
  rows,
  format = "int",
  tone = "grass",
  empty = "Nothing yet.",
  max: maxRows,
}: {
  rows: Array<{ key: string; label: React.ReactNode; value: number; sub?: React.ReactNode; href?: string }>;
  format?: Format;
  tone?: "grass" | "hard" | "clay" | "brand" | "ball";
  empty?: string;
  max?: number;
}) {
  const shown = maxRows ? rows.slice(0, maxRows) : rows;
  const top = Math.max(1, ...shown.map((r) => r.value));
  if (!shown.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  const bar = { grass: "bg-grass/15", hard: "bg-hard/15", clay: "bg-clay/15", brand: "bg-brand/15", ball: "bg-ball/40" }[tone];
  return (
    <ul className="space-y-1">
      {shown.map((r) => {
        const inner = (
          <>
            <span className={cn("absolute inset-y-0 left-0 rounded-md", bar)} style={{ width: `${(r.value / top) * 100}%` }} aria-hidden />
            <span className="relative min-w-0 flex-1 truncate">
              {r.label}
              {r.sub && <span className="ml-1.5 text-xs text-muted">{r.sub}</span>}
            </span>
            <span className="score relative shrink-0 text-sm font-semibold">{fmt(r.value, format)}</span>
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? (
              <Link href={r.href} className="relative flex items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
                {inner}
              </Link>
            ) : (
              <div className="relative flex items-center gap-3 rounded-md px-2 py-1.5 text-sm">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  align?: "left" | "right";
  className?: string;
  /** Hide on phones to keep the table readable. */
  hideSm?: boolean;
}

/** Dense table that scrolls sideways inside its panel on phones instead of breaking the page. */
export function Table<T>({ rows, columns, rowKey, onRowClick, empty = "Nothing to show.", className }: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  onRowClick?: (row: T) => void;
  empty?: string;
  className?: string;
}) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className={cn("-mx-4 overflow-x-auto", className)}>
      <table className="w-full min-w-full text-sm">
        <thead>
          <tr className="border-b border-line text-[0.625rem] uppercase tracking-[0.14em] text-muted">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn("whitespace-nowrap px-4 py-2 font-semibold", c.align === "right" ? "text-right" : "text-left", c.hideSm && "hidden sm:table-cell", c.className)}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={rowKey(r)}
              className={cn("border-b border-line/60 last:border-0", onRowClick && "cursor-pointer hover:bg-surface-2")}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn("px-4 py-2", c.align === "right" ? "score text-right" : "text-left", c.hideSm && "hidden sm:table-cell", c.className)}
                >
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Range picker ───────────────────────────────────────────────────────────

const SHORT: Record<RangePreset, string> = { today: "1D", "7d": "7D", "30d": "30D", "90d": "90D", "12m": "12M", all: "ALL" };

/** Preset segments (1D … ALL) plus a custom from/to, always compared with the previous period. */
export function RangePicker({ className }: { className?: string }) {
  const [r, set] = useRange();
  const [open, setOpen] = React.useState(false);
  const [from, setFrom] = React.useState(r.from ?? "");
  const [to, setTo] = React.useState(r.to ?? "");
  return (
    <div className={cn("relative flex items-center gap-1.5", className)}>
      <div role="radiogroup" aria-label="Date range" className="flex rounded-lg bg-surface-2 p-0.5 ring-1 ring-line/70">
        {RANGE_PRESETS.map((p) => (
          <button
            key={p}
            role="radio"
            aria-checked={r.range === p}
            title={PRESET_LABEL[p]}
            onClick={() => set({ range: p })}
            className={cn(
              "score rounded-md px-2 py-1 text-[0.6875rem] font-semibold transition-colors sm:px-2.5",
              r.range === p ? "bg-board text-board-ink shadow-sm" : "text-muted hover:text-ink",
            )}
          >
            {SHORT[p]}
          </button>
        ))}
      </div>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Custom dates"
        className={cn(
          "grid size-8 place-items-center rounded-lg ring-1 ring-line/70 transition-colors",
          r.range === "custom" ? "bg-board text-board-ink" : "bg-surface-2 text-muted hover:text-ink",
        )}
      >
        <CalendarRange className="size-4" />
      </button>
      {open && (
        <form
          className="absolute right-0 top-10 z-50 w-72 rounded-xl bg-surface p-3 shadow-lift ring-1 ring-line"
          onSubmit={(e) => {
            e.preventDefault();
            if (from) set({ from, to: to || undefined });
            setOpen(false);
          }}
        >
          <p className="mb-2 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-muted">Custom range</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted">
              From
              <input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-9 w-full rounded-md bg-surface-2 px-2 text-sm text-ink ring-1 ring-line" />
            </label>
            <label className="text-xs text-muted">
              To
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 h-9 w-full rounded-md bg-surface-2 px-2 text-sm text-ink ring-1 ring-line" />
            </label>
          </div>
          <p className="mt-2 text-xs text-faint">Compared with the same number of days just before.</p>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-md px-3 py-1.5 text-sm text-muted hover:text-ink">
              Cancel
            </button>
            <button type="submit" className="rounded-md bg-board px-3 py-1.5 text-sm font-semibold text-board-ink">
              Apply
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// ─── Small bits ─────────────────────────────────────────────────────────────

export function Pill({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: "neutral" | "grass" | "brand" | "hard" | "clay" | "ball" | "board"; className?: string }) {
  const tones = {
    neutral: "bg-surface-2 text-muted",
    grass: "bg-grass-soft text-grass",
    brand: "bg-brand-soft text-brand",
    hard: "bg-hard-soft text-hard",
    clay: "bg-clay-soft text-clay",
    ball: "bg-ball text-ball-ink",
    board: "bg-board text-board-ink",
  };
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold", tones[tone], className)}>{children}</span>;
}

export function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export function LoadingGrid({ cards = 8 }: { cards?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <ScoreGrid>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="skeleton h-[7.5rem] rounded-xl" />
        ))}
      </ScoreGrid>
      <div className="skeleton h-72 rounded-xl" />
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <div className="rounded-xl bg-brand-soft p-4 text-sm text-brand ring-1 ring-brand/20">
      {error instanceof Error ? error.message : "Couldn't load this section."}
    </div>
  );
}
