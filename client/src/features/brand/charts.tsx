import * as React from "react";
import { cn } from "@/lib/utils";
import { SUPPRESSED_NOTE, int, pct } from "./shared";

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const weekLabel = (iso: string) => shortDate.format(new Date(`${iso}T12:00:00Z`));

/** The drawing is as wide as its box, so labels keep their real size on a phone. */
function useWidth(ref: React.RefObject<HTMLElement>, start = 640) {
  const [w, setW] = React.useState(start);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setW(Math.max(240, Math.round(el.clientWidth) || start));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, start]);
  return w;
}

/**
 * Single-series area chart for share of recommendations over time.
 * Crosshair + tooltip on hover/touch; a hidden table for screen readers.
 */
export function ShareAreaChart({
  points,
  className,
}: {
  /** Null values are weeks suppressed for having fewer than 5 players; drawn as gaps. */
  points: Array<{ week: string; share: number | null; recommended: number | null; total: number | null }>;
  className?: string;
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const wrap = React.useRef<HTMLDivElement>(null);
  const W = useWidth(wrap);
  const H = 220;
  const pad = { t: 16, r: 8, b: 28, l: 34 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const maxRaw = Math.max(1, ...points.map((p) => p.share ?? 0));
  const step = maxRaw <= 5 ? 1 : maxRaw <= 10 ? 2 : maxRaw <= 25 ? 5 : maxRaw <= 50 ? 10 : 20;
  const max = Math.ceil((maxRaw * 1.1) / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += step) ticks.push(v);
  /** Every second week on a wide screen, fewer on a phone, always including the latest. */
  const every = Math.max(2, Math.ceil(64 / (iw / Math.max(1, points.length - 1))));
  const x = (i: number) => pad.l + (points.length <= 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  // Contiguous runs of visible weeks; a suppressed week breaks the line rather than dropping to zero.
  const runs: Array<Array<{ i: number; v: number }>> = [];
  points.forEach((p, i) => {
    if (p.share == null) return;
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1].i === i - 1) last.push({ i, v: p.share });
    else runs.push([{ i, v: p.share }]);
  });
  const line = runs.map((r) => r.map((pt, k) => `${k ? "L" : "M"}${x(pt.i).toFixed(1)},${y(pt.v).toFixed(1)}`).join(" ")).join(" ");
  const area = runs
    .filter((r) => r.length > 1)
    .map((r) => `${r.map((pt, k) => `${k ? "L" : "M"}${x(pt.i).toFixed(1)},${y(pt.v).toFixed(1)}`).join(" ")} L${x(r[r.length - 1].i)},${y(0)} L${x(r[0].i)},${y(0)} Z`)
    .join(" ");
  const lastVisible = [...points.keys()].reverse().find((i) => points[i].share != null);

  const onMove = (clientX: number) => {
    const el = wrap.current;
    if (!el || !points.length) return;
    const r = el.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * W;
    const i = Math.round(((sx - pad.l) / iw) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  const h = hover != null ? points[hover] : null;

  return (
    <div className={cn("relative", className)}>
      <div
        ref={wrap}
        className="relative touch-pan-y"
        onPointerMove={(e) => onMove(e.clientX)}
        onPointerDown={(e) => onMove(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label="Share of AI recommendations by week">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="rgb(var(--line))" strokeWidth={1} />
              <text x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-xs tabular">
                {t}%
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            (points.length - 1 - i) % every === 0 ? (
              <text key={p.week} x={x(i)} y={H - 8} textAnchor={i === points.length - 1 ? "end" : "middle"} className="fill-muted text-xs">
                {weekLabel(p.week)}
              </text>
            ) : null,
          )}
          <path d={area} fill="rgb(var(--ink) / 0.05)" />
          <path d={line} fill="none" stroke="rgb(var(--ink))" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {runs.filter((r) => r.length === 1).map((r) => (
            <circle key={`dot-${r[0].i}`} cx={x(r[0].i)} cy={y(r[0].v)} r={2.5} fill="rgb(var(--ink))" />
          ))}
          {h && hover != null && h.share != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={y(0)} stroke="rgb(var(--ink) / 0.25)" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(h.share)} r={5} fill="rgb(var(--ink))" stroke="rgb(var(--surface))" strokeWidth={2} />
            </g>
          )}
          {lastVisible != null && hover == null && (
            <circle cx={x(lastVisible)} cy={y(points[lastVisible].share!)} r={4} fill="rgb(var(--ink))" stroke="rgb(var(--surface))" strokeWidth={2} />
          )}
        </svg>
        {h && hover != null && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-max -translate-x-1/2 rounded-xl bg-panel px-3 py-2 text-sm text-panel-ink"
            style={{ left: `${Math.min(85, Math.max(15, (x(hover) / W) * 100))}%` }}
          >
            <p className="text-panel-muted">Week of {weekLabel(h.week)}</p>
            {h.share == null ? (
              <p className="mt-0.5 text-panel-ink/80">{SUPPRESSED_NOTE}</p>
            ) : (
              <>
                <p className="mt-0.5 font-semibold tabular">{pct(h.share)} share</p>
                <p className="tabular text-panel-muted">
                  {int(h.recommended ?? 0)} of {int(h.total ?? 0)} picks
                </p>
              </>
            )}
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Share of AI recommendations by week</caption>
        <thead>
          <tr>
            <th>Week</th>
            <th>Share</th>
            <th>Your picks</th>
            <th>All picks</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.week}>
              <td>{p.week}</td>
              <td>{p.share == null ? SUPPRESSED_NOTE : pct(p.share)}</td>
              <td>{p.recommended ?? "—"}</td>
              <td>{p.total ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Horizontal bar list: the longest bar is ink, the rest are gray. Null values are k-anonymity suppressed and drawn as an empty track. */
export function BarList({
  rows,
  format = int,
  max: maxProp,
}: {
  rows: Array<{ label: string; value: number | null; sub?: React.ReactNode }>;
  format?: (n: number) => string;
  max?: number;
}) {
  const max = maxProp ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  const top = Math.max(...rows.map((r) => r.value ?? 0));
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.label} title={r.value == null ? SUPPRESSED_NOTE : `${r.label}: ${format(r.value)}`}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[0.9375rem]">
            <span className="min-w-0 truncate text-ink">{r.label}</span>
            <span className="shrink-0 font-semibold tabular">
              {r.value == null ? <span className="cursor-help font-normal text-muted">—</span> : format(r.value)}
              {r.sub && <span className="ml-1.5 text-sm font-normal text-muted">{r.sub}</span>}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            {r.value != null && (
              <div
                className={cn("h-full rounded-full transition-[width] duration-700 ease-spring", r.value === top ? "bg-ink" : "bg-ink/35")}
                style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }}
              />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Funnel: each stage as a bar relative to the first, with step conversion. */
export function Funnel({ stages }: { stages: Array<{ label: string; players: number | null }> }) {
  const top = stages[0]?.players ?? Math.max(1, ...stages.map((s) => s.players ?? 0));
  return (
    <ol className="space-y-2.5">
      {stages.map((s, i) => {
        const prev = i > 0 ? stages[i - 1].players : null;
        const conv = s.players != null && prev ? (s.players / prev) * 100 : null;
        const w = s.players != null && top ? Math.max(3, (s.players / top) * 100) : 0;
        return (
          <li key={s.label} className="grid grid-cols-[6.5rem_1fr] items-center gap-3 sm:grid-cols-[8rem_1fr]" title={s.players == null ? SUPPRESSED_NOTE : undefined}>
            <span className="text-[0.9375rem] text-ink">{s.label}</span>
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-8 min-w-0 flex-1 overflow-hidden rounded-lg bg-surface-2">
                {s.players != null && (
                  <div
                    className="h-full rounded-lg bg-ink transition-[width] duration-700 ease-spring"
                    style={{ width: `${w}%`, opacity: Math.max(0.3, 1 - i * 0.18) }}
                  />
                )}
              </div>
              <span className="w-[5.25rem] shrink-0 whitespace-nowrap text-right text-[0.9375rem] font-semibold leading-tight tabular">
                {s.players == null ? <span className="cursor-help font-normal text-muted">—</span> : int(s.players)}
                {i > 0 && <span className="block text-xs font-normal text-muted">{conv == null ? "" : `${conv.toFixed(1)}% step`}</span>}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Ring meter for a single percentage. */
export function Ring({ value, size = 112, className }: { value: number | null; size?: number; className?: string }) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className={cn("relative shrink-0", className)} style={{ width: size, height: size }} title={value == null ? SUPPRESSED_NOTE : undefined}>
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--surface-2))" strokeWidth={8} />
        {value != null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgb(var(--ink))"
            strokeWidth={8}
            strokeLinecap="round"
            strokeDasharray={`${(Math.min(100, value) / 100) * c} ${c}`}
          />
        )}
      </svg>
      <span className="display absolute inset-0 grid place-items-center text-2xl tabular">{value == null ? "—" : `${value.toFixed(1)}%`}</span>
    </div>
  );
}
