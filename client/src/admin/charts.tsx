import * as React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmt, SERIES, tickLabel, useTokens, type Format, type RangeInfo, type Token } from "./lib";

/**
 * Recharts wrappers styled as a broadcast graphic: hairline grid, mono ticks,
 * court colours resolved from the current day/night theme.
 */

export interface SeriesDef {
  key: string;
  label: string;
  color?: Token;
  /** Dashed, e.g. the previous period. */
  dashed?: boolean;
}

type Row = Record<string, number | string | null>;

function ChartTooltip({ active, payload, label, format, bucket }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string; dataKey: string }>; label?: string; format: Format; bucket?: RangeInfo["bucket"] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg bg-board px-3 py-2 text-board-ink shadow-lift ring-1 ring-board-line">
      {label && <p className="mb-1 text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-board-muted">{/^\d{4}-\d{2}-\d{2}$/.test(label) ? tickLabel(label, bucket) : label}</p>}
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-xs">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="text-board-muted">{p.name}</span>
          <span className="score ml-auto pl-3 font-semibold">{fmt(p.value, format)}</span>
        </p>
      ))}
    </div>
  );
}

function axes(tokens: Record<Token, string>, format: Format, bucket?: RangeInfo["bucket"], categorical = false) {
  const tick = { fill: tokens.muted, fontSize: 10, fontFamily: '"JetBrains Mono", monospace' };
  return (
    <>
      <CartesianGrid stroke={tokens.line} strokeDasharray="2 4" vertical={false} />
      <XAxis
        dataKey="t"
        tick={tick}
        tickLine={false}
        axisLine={{ stroke: tokens.line }}
        tickFormatter={categorical ? undefined : (v: string) => tickLabel(v, bucket)}
        minTickGap={18}
        interval="preserveStartEnd"
      />
      <YAxis tick={tick} tickLine={false} axisLine={false} width={format === "cents" ? 60 : 44} tickFormatter={(v: number) => fmt(v, format, { compact: true })} allowDecimals={format !== "int"} />
    </>
  );
}

/** Time series: area (default), line or stacked bars. Data rows look like { t, a, b }. */
export function TrendChart({
  data,
  series,
  format = "int",
  kind = "area",
  bucket,
  height = 240,
  stacked,
  legend,
  categorical,
}: {
  data: Row[];
  series: SeriesDef[];
  format?: Format;
  kind?: "area" | "line" | "bar";
  bucket?: RangeInfo["bucket"];
  height?: number;
  stacked?: boolean;
  legend?: boolean;
  /** X values are labels, not dates. */
  categorical?: boolean;
}) {
  const tokens = useTokens();
  const color = (s: SeriesDef, i: number) => tokens[s.color ?? SERIES[i % SERIES.length]];
  const tooltip = <Tooltip content={<ChartTooltip format={format} bucket={bucket} />} cursor={{ stroke: tokens.faint, strokeDasharray: "3 3", fill: tokens["surface-2"] }} />;
  const legendEl = legend ? <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11, color: tokens.muted }} /> : null;
  return (
    <div style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        {kind === "bar" ? (
          <BarChart data={data} margin={{ top: 6, right: 4, left: -8, bottom: 0 }}>
            {axes(tokens, format, bucket, categorical)}
            {tooltip}
            {legendEl}
            {series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={color(s, i)} stackId={stacked ? "a" : undefined} radius={stacked ? 0 : [3, 3, 0, 0]} maxBarSize={28} />
            ))}
          </BarChart>
        ) : kind === "line" ? (
          <LineChart data={data} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
            {axes(tokens, format, bucket, categorical)}
            {tooltip}
            {legendEl}
            {series.map((s, i) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={color(s, i)} strokeWidth={2} strokeDasharray={s.dashed ? "4 4" : undefined} dot={false} activeDot={{ r: 3 }} />
            ))}
          </LineChart>
        ) : (
          <AreaChart data={data} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
            <defs>
              {series.map((s, i) => (
                <linearGradient key={s.key} id={`cc-grad-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor={color(s, i)} stopOpacity={0.3} />
                  <stop offset="1" stopColor={color(s, i)} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            {axes(tokens, format, bucket, categorical)}
            {tooltip}
            {legendEl}
            {series.map((s, i) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stroke={color(s, i)}
                strokeWidth={2}
                strokeDasharray={s.dashed ? "4 4" : undefined}
                fill={s.dashed ? "transparent" : `url(#cc-grad-${s.key})`}
                stackId={stacked ? "a" : undefined}
                dot={false}
                activeDot={{ r: 3 }}
              />
            ))}
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

/** Current period vs previous period on one chart (previous dashed), aligned by position. */
export function CompareChart({
  current,
  previous,
  format = "int",
  bucket,
  height = 240,
  label = "This period",
}: {
  current: Array<{ t: string; v: number }>;
  previous?: Array<{ t: string; v: number }>;
  format?: Format;
  bucket?: RangeInfo["bucket"];
  height?: number;
  label?: string;
}) {
  const data = current.map((p, i) => ({ t: p.t, cur: p.v, prev: previous?.[i]?.v ?? null }));
  const series: SeriesDef[] = [{ key: "cur", label, color: "grass" }];
  if (previous) series.push({ key: "prev", label: "Previous period", color: "faint" as Token, dashed: true });
  return <TrendChart data={data} series={series} format={format} bucket={bucket} height={height} />;
}

/** Donut with a big centre number (plan mix, account types). */
export function Donut({
  rows,
  format = "int",
  centerLabel,
  height = 180,
}: {
  rows: Array<{ key: string; label: string; value: number; color?: Token }>;
  format?: Format;
  centerLabel?: string;
  height?: number;
}) {
  const tokens = useTokens();
  const total = rows.reduce((a, r) => a + r.value, 0);
  return (
    <div className="flex flex-wrap items-center justify-center gap-4">
      <div className="relative shrink-0" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={rows.filter((r) => r.value > 0)} dataKey="value" nameKey="label" innerRadius="68%" outerRadius="100%" stroke={tokens.surface} strokeWidth={2} isAnimationActive={false}>
              {rows
                .filter((r) => r.value > 0)
                .map((r, i) => (
                  <Cell key={r.key} fill={tokens[r.color ?? SERIES[i % SERIES.length]]} />
                ))}
            </Pie>
            <Tooltip content={<ChartTooltip format={format} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="score text-xl font-semibold leading-none">{fmt(total, format, { compact: true })}</p>
            {centerLabel && <p className="mt-1 text-[0.625rem] uppercase tracking-[0.14em] text-muted">{centerLabel}</p>}
          </div>
        </div>
      </div>
      <ul className="min-w-[11rem] flex-1 space-y-1.5 text-sm">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: tokens[r.color ?? SERIES[i % SERIES.length]] }} />
            <span className="min-w-0 flex-1 truncate text-muted">{r.label}</span>
            <span className="score font-semibold">{fmt(r.value, format, { compact: true })}</span>
            <span className="score w-10 text-right text-xs text-faint">{total ? Math.round((r.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Retention triangle: rows are signup cohorts, columns are periods since signup,
 * each cell shaded by its share. Scrolls sideways on phones.
 */
export function CohortGrid({
  cohorts,
  periodLabel = "M",
}: {
  cohorts: Array<{ cohort: string; size: number; values: Array<number | null> }>;
  periodLabel?: string;
}) {
  const tokens = useTokens();
  const cols = Math.max(0, ...cohorts.map((c) => c.values.length));
  if (!cohorts.length) return <p className="py-6 text-center text-sm text-muted">Not enough history for cohorts yet.</p>;
  return (
    <div className="-mx-4 overflow-x-auto px-4">
      <table className="score w-full border-separate border-spacing-[3px] text-[0.6875rem]">
        <thead>
          <tr className="text-muted">
            <th className="sticky left-0 bg-surface pr-2 text-left font-semibold">Cohort</th>
            <th className="pr-2 text-right font-semibold">Users</th>
            {Array.from({ length: cols }, (_, i) => (
              <th key={i} className="min-w-[2.6rem] text-center font-semibold">
                {periodLabel}
                {i}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c) => (
            <tr key={c.cohort}>
              <td className="sticky left-0 whitespace-nowrap bg-surface pr-2 text-muted">{c.cohort}</td>
              <td className="pr-2 text-right">{c.size}</td>
              {Array.from({ length: cols }, (_, i) => {
                const v = c.values[i];
                if (v == null) return <td key={i} />;
                const a = Math.max(0.06, Math.min(1, v / 100));
                return (
                  <td
                    key={i}
                    className="rounded-[3px] px-1 py-1.5 text-center font-semibold"
                    style={{ background: tokens.grass.replace("rgb(", "rgba(").replace(")", `,${a})`), color: a > 0.55 ? tokens.surface : tokens.ink }}
                    title={`${c.cohort} · ${periodLabel}${i}: ${v.toFixed(1)}%`}
                  >
                    {Math.round(v)}%
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
