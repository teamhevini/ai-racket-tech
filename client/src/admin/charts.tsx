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
 * Recharts wrappers: hairline grid, small plain ticks, ink for the line that matters
 * and quiet tints for the rest, resolved from the current day/night theme.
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
    <div className="rounded-xl bg-panel px-3 py-2 text-panel-ink">
      {label && <p className="mb-1 text-xs text-panel-muted">{/^\d{4}-\d{2}-\d{2}$/.test(label) ? tickLabel(label, bucket) : label}</p>}
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-[0.8125rem]">
          <span className="size-2 rounded-full ring-1 ring-panel-muted" style={{ background: p.color }} />
          <span className="text-panel-muted">{p.name}</span>
          <span className="ml-auto pl-3 tabular font-semibold">{fmt(p.value, format)}</span>
        </p>
      ))}
    </div>
  );
}

function axes(tokens: Record<Token, string>, format: Format, bucket?: RangeInfo["bucket"], categorical = false) {
  const tick = { fill: tokens.muted, fontSize: 12 };
  return (
    <>
      <CartesianGrid stroke={tokens.line} vertical={false} />
      <XAxis
        dataKey="t"
        tick={tick}
        tickLine={false}
        axisLine={{ stroke: tokens.line }}
        tickFormatter={categorical ? undefined : (v: string) => tickLabel(v, bucket)}
        minTickGap={28}
        interval="preserveStartEnd"
      />
      <YAxis tick={tick} tickLine={false} axisLine={false} width={format === "cents" ? 60 : 48} tickFormatter={(v: number) => fmt(v, format, { compact: true })} allowDecimals={format !== "int"} />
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
  const legendEl = legend ? <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 13, paddingTop: 8 }} formatter={(v: string) => <span style={{ color: tokens.muted }}>{v}</span>} /> : null;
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
                fill={s.dashed ? "transparent" : color(s, i)}
                fillOpacity={0.05}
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
  const series: SeriesDef[] = [{ key: "cur", label, color: "c1" }];
  if (previous) series.push({ key: "prev", label: "Previous period", color: "faint", dashed: true });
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
            <p className="display text-[1.375rem] leading-none tabular">{fmt(total, format, { compact: true })}</p>
            {centerLabel && <p className="mt-1 text-[0.8125rem] text-muted">{centerLabel}</p>}
          </div>
        </div>
      </div>
      <ul className="min-w-[11rem] flex-1 space-y-2 text-[0.9375rem]">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center gap-2">
            <span className="size-3 shrink-0 rounded" style={{ background: tokens[r.color ?? SERIES[i % SERIES.length]] }} />
            <span className="min-w-0 flex-1 truncate text-muted">{r.label}</span>
            <span className="font-semibold tabular">{fmt(r.value, format, { compact: true })}</span>
            <span className="w-10 text-right text-sm tabular text-muted">{total ? Math.round((r.value / total) * 100) : 0}%</span>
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
  /** On a dark card the same strength of ink reads lighter, so it stops earlier. */
  const deepest = tokens.ink.startsWith("rgb(17") ? 0.42 : 0.26;
  const cols = Math.max(0, ...cohorts.map((c) => c.values.length));
  if (!cohorts.length) return <p className="py-6 text-center text-sm text-muted">Not enough history for cohorts yet.</p>;
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
      <table className="w-full border-separate border-spacing-[3px] text-xs tabular">
        <thead>
          <tr className="text-muted">
            <th className="sticky left-0 bg-surface pr-2 text-left font-medium">Cohort</th>
            <th className="pr-2 text-right font-medium">Users</th>
            {Array.from({ length: cols }, (_, i) => (
              <th key={i} className="min-w-[2.6rem] text-center font-medium">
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
                // Shades stop short of the middle, so ink stays readable on every one of them.
                const a = 0.04 + Math.max(0, Math.min(1, v / 100)) * deepest;
                return (
                  <td
                    key={i}
                    className="rounded-md px-1 py-2 text-center font-semibold text-ink"
                    style={{ background: tokens.ink.replace("rgb(", "rgba(").replace(")", `,${a})`)}}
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
