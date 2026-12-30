import * as React from "react";
import { Link } from "wouter";
import { ArrowDownRight, ArrowUpRight, CalendarRange, Info, Minus } from "lucide-react";
import { RANGE_PRESETS, PRESET_LABEL, type RangePreset } from "@shared/admin-range";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fmt, fmtChange, useRange, useTokens, type Format, type Metric, type Point } from "./lib";

/**
 * The command centre's building blocks: white cards on court white, ink numbers, plain
 * sentence-case labels. Color only says "better" (green) or "worse" (red) than before.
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
    <section id={id} className={cn("cc-avoid-break min-w-0 rounded-3xl bg-surface", className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
          <div className="min-w-[11rem] flex-1">
            {title && <h2 className="text-[1.0625rem] font-semibold leading-snug">{title}</h2>}
            {subtitle && <p className="text-sm leading-snug text-muted">{subtitle}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={cn("px-4 pb-4 sm:px-5 sm:pb-5", !(title || action) && "pt-4 sm:pt-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Page heading inside the shell: title, one-line description, right-side actions. */
export function SectionHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="display text-[2.125rem] leading-[1.1]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[0.9375rem] leading-snug text-muted">{description}</p>}
      </div>
      {actions && <div className="cc-noprint flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ─── Deltas and sparklines ──────────────────────────────────────────────────

/** % change in words and an arrow. `invert` for metrics where down is good (churn, unsubscribes). */
export function Delta({ change, invert, className }: { change: number | null; invert?: boolean; className?: string }) {
  if (change == null)
    return <span className={cn("text-[0.8125rem] font-medium text-ink", className)}>NEW</span>;
  const flat = Math.abs(change) < 0.5;
  const good = flat ? null : invert ? change < 0 : change > 0;
  const Icon = flat ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 whitespace-nowrap text-[0.8125rem] font-medium tabular",
        good == null ? "text-muted" : good ? "text-grass" : "text-danger",
        className,
      )}
    >
      <Icon className="size-3" aria-hidden />
      {fmtChange(change)}
    </span>
  );
}

export function Sparkline({ points, className, height = 36 }: { points: Point[]; className?: string; height?: number }) {
  const tokens = useTokens();
  if (!points.length) return <div className={className} style={{ height }} />;
  const W = 120;
  const H = height;
  const max = Math.max(...points.map((p) => p.v));
  const min = Math.min(0, ...points.map((p) => p.v));
  const span = max - min || 1;
  const x = (i: number) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => H - 2 - ((v - min) / span) * (H - 4);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("block w-full", className)} style={{ height }} aria-hidden>
      <path d={d} fill="none" stroke={tokens.ink} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// ─── Score cards ────────────────────────────────────────────────────────────

/**
 * Headline number with its change vs the previous period and a sparkline.
 * Optional href turns the whole card into a drill-down link.
 */
export function ScoreCard({ m, href, invert, className }: { m: Metric; href?: string; invert?: boolean; className?: string }) {
  const body = (
    <>
      <p className="line-clamp-2 text-sm leading-snug text-muted" title={m.hint}>
        {m.label}
      </p>
      <p className="display mt-1 text-[1.75rem] leading-tight tabular">{fmt(m.value, m.format, { compact: true })}</p>
      <div className="mt-0.5 flex min-h-[1.25rem] flex-wrap items-center gap-x-1.5">
        {m.prev != null && <Delta change={m.change} invert={invert} />}
        {m.prev != null && <span className="truncate text-[0.8125rem] text-muted tabular">vs {fmt(m.prev, m.format, { compact: true })}</span>}
      </div>
      {m.spark && <Sparkline points={m.spark} className="mt-auto pt-3" height={44} />}
    </>
  );
  const cls = cn(
    "cc-avoid-break flex min-w-0 flex-col rounded-3xl bg-surface p-4",
    href && "lift",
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
  return <div className={cn("grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4", className)}>{children}</div>;
}

/** Live numbers, straight on the page: three across on a phone, one row on a wide screen. */
export function Scoreboard({ items, live, className }: { items: Array<{ label: string; value: React.ReactNode; sub?: React.ReactNode }>; live?: boolean; className?: string }) {
  return (
    <div className={cn("cc-avoid-break pb-4", className)}>
      {live && (
        <p className="mb-2 flex items-center gap-2 text-sm text-muted">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-ok" />
          </span>
          Live
        </p>
      )}
      <dl className="grid grid-cols-3 gap-x-4 gap-y-5 sm:flex sm:gap-x-12">
        {items.map((it) => (
          <div key={it.label} className="flex min-w-0 flex-col">
            <dt className="text-sm leading-snug text-muted">{it.label}</dt>
            <dd className="display mt-auto text-[1.75rem] leading-tight tabular">{it.value}</dd>
            {it.sub && <dd className="text-[0.8125rem] leading-tight text-muted tabular">{it.sub}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

// ─── Lists and tables ───────────────────────────────────────────────────────

/** Horizontal bar list (top cities, plan mix…). Values share one scale. */
export function BarList({
  rows,
  format = "int",
  empty = "Nothing yet.",
  max: maxRows,
}: {
  rows: Array<{ key: string; label: React.ReactNode; value: number; sub?: React.ReactNode; href?: string }>;
  format?: Format;
  empty?: string;
  max?: number;
}) {
  const shown = maxRows ? rows.slice(0, maxRows) : rows;
  const top = Math.max(1, ...shown.map((r) => r.value));
  if (!shown.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  const bar = "bg-ink/[0.07]";
  return (
    <ul className="space-y-1">
      {shown.map((r) => {
        const inner = (
          <>
            <span className={cn("absolute inset-y-0 left-0 rounded-lg", bar)} style={{ width: `${(r.value / top) * 100}%` }} aria-hidden />
            <span className="relative min-w-0 flex-1 truncate">
              {r.label}
              {r.sub && <span className="ml-1.5 text-xs text-muted">{r.sub}</span>}
            </span>
            <span className="relative shrink-0 font-semibold tabular">{fmt(r.value, format)}</span>
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? (
              <Link href={r.href} className="relative flex min-h-11 items-center gap-3 rounded-lg px-2.5 text-[0.9375rem] hover:bg-surface-2">
                {inner}
              </Link>
            ) : (
              <div className="relative flex min-h-9 items-center gap-3 rounded-lg px-2.5 text-[0.9375rem]">{inner}</div>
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
    <div className={cn("-mx-4 overflow-x-auto sm:-mx-5", className)}>
      <table className="w-full min-w-full text-sm">
        <thead>
          <tr className="border-b border-line text-[0.8125rem] text-muted">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn("whitespace-nowrap px-3 py-2 font-medium first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5", c.align === "right" ? "text-right" : "text-left", c.hideSm && "hidden sm:table-cell", c.className)}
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
              className={cn("border-b border-line last:border-0", onRowClick && "cursor-pointer hover:bg-surface-2")}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={cn("px-3 py-2.5 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5", c.align === "right" ? "text-right tabular" : "text-left", c.hideSm && "hidden sm:table-cell", c.className)}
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

// ─── Segments ───────────────────────────────────────────────────────────────

/** The gray track and white thumb of every switch between views; scrolls sideways if it has to. */
export const segTrack = "flex max-w-full overflow-x-auto rounded-full bg-surface-2 p-1 scrollbar-none";
export const segItem = (on: boolean, className?: string) =>
  cn(
    "min-h-9 shrink-0 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition-colors",
    on ? "bg-surface text-ink shadow-[0_1px_4px_rgb(0_0_0/0.14)] dark:bg-ink/20" : "text-muted hover:text-ink",
    className,
  );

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
      <div role="radiogroup" aria-label="Date range" className="flex rounded-full bg-surface-2 p-1">
        {RANGE_PRESETS.map((p) => (
          <button
            key={p}
            role="radio"
            aria-checked={r.range === p}
            title={PRESET_LABEL[p]}
            onClick={() => set({ range: p })}
            className={segItem(r.range === p, "px-2.5 sm:px-3")}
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
          "grid size-11 place-items-center rounded-full transition-colors",
          r.range === "custom" ? "bg-ink text-bg" : "bg-surface-2 text-muted hover:text-ink",
        )}
      >
        <CalendarRange className="size-[1.125rem]" strokeWidth={1.75} />
      </button>
      {open && (
        <form
          className="grow-down absolute right-0 top-[3.25rem] z-50 w-80 rounded-3xl bg-surface p-4 shadow-lift"
          onSubmit={(e) => {
            e.preventDefault();
            if (from) set({ from, to: to || undefined });
            setOpen(false);
          }}
        >
          <p className="mb-3 text-[1.0625rem] font-semibold">Custom range</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 text-sm text-muted">
              From
              <input type="date" required value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 h-11 w-full min-w-0 rounded-xl bg-surface-2 px-2.5 text-sm text-ink" />
            </label>
            <label className="min-w-0 text-sm text-muted">
              To
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 h-11 w-full min-w-0 rounded-xl bg-surface-2 px-2.5 text-sm text-ink" />
            </label>
          </div>
          <p className="mt-3 text-sm text-muted">Compared with the same number of days just before.</p>
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)} type="button">
              Cancel
            </Button>
            <Button type="submit" variant="ink">
              Apply
            </Button>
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
    grass: "bg-surface-2 text-grass",
    brand: "bg-surface-2 text-danger",
    hard: "bg-surface-2 text-ink",
    clay: "bg-surface-2 text-clay",
    ball: "bg-ink text-bg",
    board: "bg-ink text-bg",
  };
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1 text-xs font-medium leading-none", tones[tone], className)}>{children}</span>;
}

export function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm leading-relaxed text-muted">
      <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export function LoadingGrid({ cards = 8 }: { cards?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <ScoreGrid>
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="skeleton h-[8.5rem] rounded-3xl" />
        ))}
      </ScoreGrid>
      <div className="skeleton h-72 rounded-3xl" />
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <div className="rounded-3xl bg-surface p-5 text-[0.9375rem] text-danger">
      {error instanceof Error ? error.message : "Couldn't load this section."}
    </div>
  );
}
