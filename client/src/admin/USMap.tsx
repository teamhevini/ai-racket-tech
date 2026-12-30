import * as React from "react";
import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import type { Feature, Geometry } from "geojson";
// Pre-projected (Albers USA) for a 975×610 viewBox, so it's drawn with no projection.
// Imported so Vite bundles it into this lazy chunk.
import statesTopo from "us-atlas/states-albers-10m.json";
import { cn } from "@/lib/utils";
import { useTokens } from "./lib";

const W = 975;
const H = 610;

type StateFeature = Feature<Geometry, { name: string }> & { id: string };

let cachedStates: Array<{ id: string; name: string; d: string; centroid: [number, number] }> | null = null;
function stateShapes() {
  if (cachedStates) return cachedStates;
  const topo = statesTopo as unknown as Topology<{ states: GeometryCollection<{ name: string }> }>;
  const fc = feature(topo, topo.objects.states) as unknown as { features: StateFeature[] };
  const path = geoPath();
  cachedStates = fc.features.map((f) => ({ id: String(f.id).padStart(2, "0"), name: f.properties.name, d: path(f) ?? "", centroid: path.centroid(f) as [number, number] }));
  return cachedStates;
}

// The same Albers USA projection the atlas was built with, for city dots.
const project = geoAlbersUsa().scale(1300).translate([487.5, 305]);

export interface MapState {
  fips: string;
  state: string;
  label: string;
  value: number;
  /** Lines for the tooltip, e.g. ["12 players", "1 shop"]. */
  tip: string[];
}
export interface MapCity {
  key: string;
  label: string;
  state: string;
  lat: number;
  lng: number;
  value: number;
  tip: string[];
}

interface Tip {
  x: number;
  y: number;
  title: string;
  lines: string[];
}

/**
 * Choropleth of US states plus city dots, states in grays, cities in ink. Hover (or tap) shows a
 * tooltip; clicking a state selects it, clicking it again clears.
 */
export function USMap({
  states,
  cities,
  alert,
  metricLabel,
  selected,
  onSelect,
}: {
  states: MapState[];
  cities: MapCity[];
  /** The metric is a problem to fix: its dots use the accent. */
  alert?: boolean;
  metricLabel: string;
  selected: string | null;
  onSelect: (state: string | null) => void;
}) {
  const tokens = useTokens();
  const shapes = React.useMemo(stateShapes, []);
  const byFips = React.useMemo(() => new Map(states.map((s) => [s.fips, s])), [states]);
  const max = Math.max(1, ...states.map((s) => s.value));
  const cityMax = Math.max(1, ...cities.map((c) => c.value));
  const wrap = React.useRef<HTMLDivElement>(null);
  const [tip, setTip] = React.useState<Tip | null>(null);
  const color = tokens.ink;
  const dot = alert ? tokens.mark : tokens.ink;

  const showTip = (e: React.PointerEvent | React.FocusEvent, title: string, lines: string[], at?: [number, number]) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    let x: number;
    let y: number;
    if ("clientX" in e) {
      x = e.clientX - box.left;
      y = e.clientY - box.top;
    } else {
      // Keyboard focus: anchor to the shape's centre.
      const [cx, cy] = at ?? [W / 2, H / 2];
      x = (cx / W) * box.width;
      y = (cy / H) * box.height;
    }
    setTip({ x, y, title, lines });
  };

  const dots = React.useMemo(
    () =>
      cities
        .filter((c) => c.value > 0)
        .map((c) => ({ c, p: project([c.lng, c.lat]) }))
        .filter((x): x is { c: MapCity; p: [number, number] } => !!x.p)
        .sort((a, b) => b.c.value - a.c.value),
    [cities],
  );

  return (
    <div ref={wrap} className="relative w-full" onPointerLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="group" aria-label={`US map of ${metricLabel.toLowerCase()} by state`}>
        <g>
          {shapes.map((s) => {
            const row = byFips.get(s.id);
            const v = row?.value ?? 0;
            const t = v > 0 ? Math.sqrt(v / max) : 0;
            const isSel = !!row && selected === row.state;
            const dim = selected && !isSel;
            const title = row?.label ?? s.name;
            const lines = row?.tip ?? ["No data yet"];
            return (
              <path
                key={s.id}
                d={s.d}
                fill={v > 0 ? color : tokens["surface-2"]}
                fillOpacity={v > 0 ? (0.08 + 0.4 * t) * (dim ? 0.45 : 1) : dim ? 0.6 : 1}
                stroke={isSel ? tokens.ink : tokens.surface}
                strokeWidth={isSel ? 2 : 0.75}
                strokeLinejoin="round"
                className={cn("outline-none transition-[fill-opacity]", row && "cursor-pointer focus-visible:stroke-[3]")}
                tabIndex={row ? 0 : -1}
                role={row ? "button" : undefined}
                aria-label={row ? `${title}: ${lines.join(", ")}` : undefined}
                aria-pressed={row ? isSel : undefined}
                onPointerMove={(e) => showTip(e, title, lines)}
                onPointerDown={(e) => showTip(e, title, lines)}
                onFocus={(e) => showTip(e, title, lines, s.centroid)}
                onBlur={() => setTip(null)}
                onClick={() => row && onSelect(isSel ? null : row.state)}
                onKeyDown={(e) => {
                  if (row && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onSelect(isSel ? null : row.state);
                  }
                }}
              />
            );
          })}
        </g>
        <g>
          {dots.map(({ c, p }) => {
            const r = 2.5 + Math.sqrt(c.value / cityMax) * 11;
            const dim = selected && selected !== c.state;
            return (
              <circle
                key={c.key}
                cx={p[0]}
                cy={p[1]}
                r={r}
                fill={dot}
                fillOpacity={dim ? 0.15 : 0.8}
                stroke={tokens.surface}
                strokeWidth={1}
                className="cursor-pointer"
                aria-hidden
                onPointerMove={(e) => showTip(e, c.label, c.tip)}
                onPointerDown={(e) => showTip(e, c.label, c.tip)}
                onClick={() => onSelect(selected === c.state ? null : c.state)}
              />
            );
          })}
        </g>
      </svg>

      {tip && (
        <div
          className="pointer-events-none absolute z-10 min-w-[8rem] max-w-[14rem] rounded-xl bg-panel px-3 py-2 text-panel-ink"
          style={{
            left: Math.min(Math.max(tip.x, 70), (wrap.current?.clientWidth ?? 300) - 70),
            top: tip.y,
            transform: `translate(-50%, ${tip.y < 90 ? "16px" : "calc(-100% - 12px)"})`,
          }}
          role="status"
        >
          <p className="truncate text-xs text-panel-muted">{tip.title}</p>
          {tip.lines.map((l) => (
            <p key={l} className="text-sm leading-snug tabular">
              {l}
            </p>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[0.8125rem] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="tabular">0</span>
          <span
            className="h-2 w-24 rounded-full"
            style={{ background: `linear-gradient(to right, ${tokens["surface-2"]}, ${color.replace("rgb(", "rgba(").replace(")", ",0.48)")})` }}
            aria-hidden
          />
          <span className="tabular">{max.toLocaleString("en-US")}</span>
          <span>{metricLabel.toLowerCase()} by state</span>
        </span>
        {dots.length > 0 && (
          <span className="flex items-center gap-1.5">
            <svg width="22" height="12" aria-hidden>
              <circle cx="4" cy="8" r="3" fill={dot} fillOpacity={0.8} />
              <circle cx="15" cy="6" r="5.5" fill={dot} fillOpacity={0.8} />
            </svg>
            city, sized by {metricLabel.toLowerCase()}
          </span>
        )}
        <span>Tap a state to filter</span>
      </div>
    </div>
  );
}
