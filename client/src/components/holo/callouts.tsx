import * as React from "react";

export type Point = { x: number; y: number; z: number };
export type Callout = { id: string; title: string; value: string; anchor: Point };
/** Turns a point on the racket into a place on the screen. */
export type Project = (p: Point) => { x: number; y: number };

/**
 * Spec labels that follow the racket: stacked down each side, with a line to the spot they describe.
 * Call `place` after every drawn frame and put `layer` over the picture. `place` never changes.
 */
export function useCallouts(labels: Callout[]) {
  const nodes = React.useRef<Record<string, HTMLDivElement | null>>({});
  const svg = React.useRef<SVGSVGElement>(null);
  const [active, setActive] = React.useState<string | null>(null);
  const latest = React.useRef(labels);
  latest.current = labels;

  const place = React.useCallback((at: Project, W: number, H: number) => {
    if (!latest.current.length) return;
    const pts = latest.current.map((l) => ({ l, ...at(l.anchor) }));
    const sides: Record<"L" | "R", typeof pts> = { L: [], R: [] };
    for (const p of pts) (p.x < W / 2 ? sides.L : sides.R).push(p);
    let d = "";
    for (const side of ["L", "R"] as const) {
      const list = sides[side].sort((a, b) => a.y - b.y);
      let prev = -Infinity;
      for (const p of list) {
        const y = Math.max(prev + 46, Math.min(H - 30, Math.max(24, p.y)));
        prev = y;
        const node = nodes.current[p.l.id];
        const x = side === "L" ? 8 : W - 8;
        if (node) {
          node.style.transform = `translate(${side === "L" ? x : x - node.offsetWidth}px, ${y - 18}px)`;
          node.style.opacity = "1";
        }
        const ex = side === "L" ? x + (node?.offsetWidth ?? 100) : x - (node?.offsetWidth ?? 100);
        d += `M${ex},${y} L${(ex + p.x) / 2},${y} L${p.x},${p.y} `;
      }
    }
    svg.current?.querySelector("path")?.setAttribute("d", d);
    const dots = svg.current?.querySelectorAll("circle");
    pts.forEach((p, i) => {
      dots?.[i]?.setAttribute("cx", String(p.x));
      dots?.[i]?.setAttribute("cy", String(p.y));
    });
  }, []);

  const layer = labels.length ? (
    <>
      <svg ref={svg} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <path fill="none" stroke="rgb(var(--ink) / 0.35)" strokeWidth={1} strokeDasharray="3 3" />
        {labels.map((l) => (
          <circle key={l.id} r={active === l.id ? 5 : 3} fill="rgb(var(--brand))" />
        ))}
      </svg>
      {labels.map((l) => (
        <div
          key={l.id}
          ref={(n) => (nodes.current[l.id] = n)}
          onPointerEnter={() => setActive(l.id)}
          onPointerLeave={() => setActive(null)}
          className="absolute left-0 top-0 max-w-[9.5rem] rounded-xl border border-line/70 bg-surface/80 px-2.5 py-1.5 opacity-0 shadow-card backdrop-blur-md transition-opacity duration-500"
        >
          <p className="text-[0.6875rem] font-medium text-muted">{l.title}</p>
          <p className="truncate text-xs font-semibold text-ink">{l.value}</p>
        </div>
      ))}
      <ul className="sr-only">
        {labels.map((l) => (
          <li key={l.id}>
            {l.title}: {l.value}
          </li>
        ))}
      </ul>
    </>
  ) : null;

  return { place, layer };
}

export interface HoloSpecs {
  headSize?: number | null; // sq in
  pattern?: string | null; // "16x19"
  beam?: string | null;
  balance?: string | null;
  weight?: number | null;
  stiffness?: number | null;
  tension?: { mains?: string | number | null; crosses?: string | number | null } | null;
  stringName?: string | null;
}

export function parsePattern(p?: string | null) {
  const m = String(p ?? "").match(/(\d+)\s*[x×]\s*(\d+)/i);
  return m ? { mains: +m[1], crosses: +m[2] } : { mains: 16, crosses: 19 };
}

/** The spec labels for a racket: four on a phone or in a small spot, all of them otherwise. `geom` is the head's half width, half height and center (cm). */
export function useSpecLabels(specs: HoloSpecs, { rx, ry, cy }: { rx: number; ry: number; cy: number }, show: boolean, compact?: boolean): Callout[] {
  const [narrow] = React.useState(() => typeof window !== "undefined" && window.innerWidth < 640);
  return React.useMemo(() => {
    if (!show) return [];
    const pat = specs.pattern ? parsePattern(specs.pattern) : null;
    const t = specs.tension;
    const tension = t?.mains ? (t.crosses && String(t.crosses) !== String(t.mains) ? `${t.mains}/${t.crosses} lbs` : `${t.mains} lbs`) : null;
    const out: Callout[] = [];
    const add = (id: string, title: string, value: string | null | undefined, x: number, y: number, z = 0) => value && out.push({ id, title, value, anchor: { x, y, z } });
    // A racket we have no specs for gets no made-up numbers.
    add("head", "Head size", specs.headSize ? `${specs.headSize} sq in` : null, rx * 0.71, cy + ry * 0.71);
    add("pattern", "String pattern", pat && `${pat.mains}×${pat.crosses}`, -rx * 0.35, cy + ry * 0.3);
    add("tension", "Tension", tension, rx * 0.3, cy - ry * 0.2);
    add("string", "String", specs.stringName, -rx * 0.25, cy - ry * 0.55);
    add("beam", "Beam", specs.beam, -rx, cy);
    add("balance", "Balance", specs.balance, 0, 32.5);
    add("weight", "Weight", specs.weight ? `${specs.weight} g` : null, 0, 9, 1.5);
    add("ra", "Stiffness", specs.stiffness ? `${specs.stiffness} RA` : null, rx * 0.55, cy - ry * 0.85);
    return compact || narrow ? out.slice(0, 4) : out;
  }, [specs, rx, ry, cy, compact, narrow, show]);
}
