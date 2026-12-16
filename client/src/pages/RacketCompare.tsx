import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Info, Plus, Search, X } from "lucide-react";
import { Page } from "@/components/Layout";
import { OpenArrow } from "@/components/motion";
import { ClearInput } from "@/components/ui/field";
import { MoreRow, Rows } from "@/components/ui/rows";
import { Card, Chip, PageHeader, Skeleton } from "@/components/ui/surface";
import { Sheet } from "@/components/ui/sheet";
import { useDocumentTitle } from "@/hooks/use-document-title";
import type { CatalogRacket } from "@/lib/types";
import { racketPath } from "@shared/seo-paths";
import {
  ATTRIBUTE_ENDS,
  ATTRIBUTE_LABEL,
  ATTRIBUTES,
  CLOSE_CALL,
  fitFor,
  type Attribute,
  type Confidence,
  type Coverage,
  type PlayLine,
  type RacketProfile,
} from "@shared/racket-profile";
import { cn } from "@/lib/utils";

export interface ProfiledRacket {
  racket: CatalogRacket;
  profile: RacketProfile;
}

export type ProfileSummary = { racketId: number; coverage: Coverage; playSources: number };

/**
 * One shade and letter per slot, never per brand: the shade follows the slot you put a racket in.
 * Every dot gets the same ink outline, so the lightest shade weighs as much as the darkest.
 */
export const SLOTS = [
  { letter: "A", color: "rgb(var(--series-a))", ink: "rgb(var(--bg))" },
  { letter: "B", color: "rgb(var(--series-b))", ink: "#0a0b0a" },
  { letter: "C", color: "rgb(var(--series-c))", ink: "rgb(var(--ink))" },
] as const;

const MAX = 3;

export const COVERAGE_LABEL: Record<Coverage, string> = {
  full: "Full play profile",
  partial: "Partial play profile",
  limited: "Little outside data yet",
};

const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: "Sources agree",
  medium: "Some agreement",
  mixed: "Sources disagree",
  low: "One source",
  estimate: "Estimated from specs",
};

/** Frames people often weigh against each other. Neutral picks: no 10IS or Hevini frame in here. */
const STARTERS: Array<[string, string]> = [
  ["Wilson|Pro Staff 97 v14", "Babolat|Pure Aero 2023"],
  ["Wilson|Blade 98 16x19 v9", "Head|Speed MP 2024"],
  ["Yonex|EZONE 98 2025", "Babolat|Pure Drive Gen 11 2025"],
  ["Head|Gravity MP 2023", "Wilson|Clash 100 v2"],
];

const keyOf = (r: { brand: string; model: string }) => `${r.brand}|${r.model}`;

function parseIds(search: string): number[] {
  const raw = new URLSearchParams(search).get("ids") ?? "";
  return [...new Set(raw.split(",").map((s) => Number(s)).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX);
}

export default function RacketCompare() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const ids = React.useMemo(() => parseIds(search), [search]);
  const setIds = (next: number[]) => navigate(next.length ? `/rackets/compare?ids=${next.join(",")}` : "/rackets/compare", { replace: true });

  const catalog = useQuery<CatalogRacket[]>({ queryKey: ["/api/rackets/search"], staleTime: 10 * 60_000 });
  const summaries = useQuery<ProfileSummary[]>({ queryKey: ["/api/racket-profiles"], staleTime: 10 * 60_000 });
  const compare = useQuery<ProfiledRacket[]>({
    queryKey: [`/api/racket-profiles/compare?ids=${ids.join(",")}`],
    enabled: ids.length > 0,
    placeholderData: (prev) => prev,
  });
  const items = React.useMemo(() => {
    const byId = new Map((compare.data ?? []).map((x) => [x.racket.id, x]));
    return ids.map((id) => byId.get(id)).filter((x): x is ProfiledRacket => !!x);
  }, [compare.data, ids]);

  const [picking, setPicking] = React.useState(false);
  const names = items.map((x) => `${x.racket.brand} ${x.racket.model}`);
  useDocumentTitle(names.length >= 2 ? `${names.join(" vs ")}: how they play | 10IS` : "Compare tennis rackets: how they actually play | 10IS");

  const byKey = React.useMemo(() => new Map((catalog.data ?? []).map((r) => [keyOf(r), r])), [catalog.data]);
  const starters = STARTERS.map(([a, b]) => [byKey.get(a), byKey.get(b)] as const).filter((p): p is readonly [CatalogRacket, CatalogRacket] => !!p[0] && !!p[1]);

  return (
    <Page>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-muted">
        <Link href="/rackets" className="inline-flex min-h-11 items-center hover:text-ink">
          Rackets
        </Link>{" "}
        / <span className="text-ink">Compare</span>
      </nav>
      <PageHeader
        eyebrow="Compare rackets"
        title={
          <>
            How they <em>actually</em> play
          </>
        }
        description="Put two or three frames side by side: power, control, spin, comfort, feel, how they swing and how forgiving they are. Scores come from player reviews and measured specs, with every source listed."
      />

      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3" aria-label="Rackets being compared">
        {Array.from({ length: MAX }).map((_, i) => {
          const x = items[i];
          if (x)
            return (
              <li key={x.racket.id}>
                <SlotCard x={x} slot={i} onRemove={() => setIds(ids.filter((id) => id !== x.racket.id))} />
              </li>
            );
          if (i > Math.max(1, items.length)) return <li key={`empty-${i}`} className="hidden sm:block" />;
          return (
            <li key={`add-${i}`}>
              <button
                type="button"
                onClick={() => setPicking(true)}
                className={cn(
                  "flex h-full min-h-[5.5rem] w-full items-center gap-3 rounded-3xl border border-dashed border-ink/25 px-4 py-3 text-left text-[0.9375rem] font-medium transition-colors hover:border-ink/60 hover:text-ink",
                  i !== items.length && "text-muted",
                )}
              >
                <SlotDot slot={i} />
                <span className="flex-1">{i === 0 ? "Pick a racket" : i === 1 ? "Add one to compare" : "Add a third (optional)"}</span>
                <Plus className="size-4" aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>

      {ids.length > 0 && compare.isLoading && <Skeleton className="mt-12 h-96 rounded-3xl" />}

      {items.length < 2 && !compare.isLoading && starters.length > 0 && (
        <section className="mt-12" aria-labelledby="starters">
          <h2 id="starters" className="display mb-4  text-[1.375rem] leading-tight">
            Often compared
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2 sm:gap-3">
            {starters.map(([a, b]) => (
              <li key={`${a.id}-${b.id}`}>
                <Link href={`/rackets/compare?ids=${a.id},${b.id}`} className="lift flex h-full items-center justify-between gap-3 rounded-3xl bg-surface px-4 py-3.5 text-[0.9375rem]">
                  <span className="min-w-0">
                    <span className="font-semibold">{a.brand} {a.model}</span> <span className="text-muted">vs</span>{" "}
                    <span className="font-semibold">{b.brand} {b.model}</span>
                  </span>
                  <OpenArrow className="text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {items.length >= 1 && (
        <div className="mt-12 space-y-14">
          <ScoreChart items={items} />
          {items.length >= 2 && <SuitsYou items={items} />}
          <SpecsTable items={items} />
          <InThreeD items={items} />
          <HowItPlays items={items} />
          <Method />
        </div>
      )}

      <RacketPicker
        open={picking}
        onOpenChange={setPicking}
        catalog={catalog.data ?? []}
        summaries={summaries.data ?? []}
        exclude={items.map((x) => x.racket.id)}
        onPick={(r) => {
          setPicking(false);
          // Build from the frames actually shown, so a stale id in the link can't swallow the pick.
          setIds([...items.map((x) => x.racket.id), r.id].slice(0, MAX));
        }}
      />
    </Page>
  );
}

function SlotDot({ slot, size = "md", hollow = false }: { slot: number; size?: "sm" | "md"; hollow?: boolean }) {
  const s = SLOTS[slot];
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full border-[1.5px] border-ink font-bold leading-none",
        size === "sm" ? "size-5 text-[0.6875rem]" : "size-6 text-xs",
        hollow && "border-dashed bg-surface text-ink",
      )}
      style={hollow ? undefined : { background: s.color, color: s.ink }}
      aria-hidden
    >
      {s.letter}
    </span>
  );
}

function SlotCard({ x, slot, onRemove }: { x: ProfiledRacket; slot: number; onRemove: () => void }) {
  const { racket: r, profile: p } = x;
  return (
    <Card className="relative flex h-full items-start gap-3 p-4">
      <SlotDot slot={slot} />
      <div className="min-w-0 flex-1 pr-8">
        <Link href={racketPath(r)} className="block text-[1.0625rem] font-semibold leading-snug hover:underline">
          <span className="block text-[0.9375rem] font-normal text-muted">{r.brand}</span>
          {r.model}
        </Link>
        <p className="mt-0.5 text-sm text-muted">{COVERAGE_LABEL[p.coverage]}</p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="absolute right-1 top-1 grid size-11 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink"
        aria-label={`Remove ${r.brand} ${r.model}`}
      >
        <X className="size-4" aria-hidden />
      </button>
    </Card>
  );
}

// ─── Scores: one row per attribute, a dot per racket on a 1–10 track ───────

function ScoreChart({ items }: { items: ProfiledRacket[] }) {
  return (
    <section aria-labelledby="scores">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 ">
        <h2 id="scores" className="display text-[1.75rem] leading-tight sm:text-4xl">
          At a glance
        </h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted" aria-label="Legend">
          <li className="flex items-center gap-1.5">
            <span className="size-3.5 rounded-full bg-ink" aria-hidden /> From player reviews
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-3.5 rounded-full border-[1.5px] border-dashed border-ink" aria-hidden /> Estimated from specs
          </li>
        </ul>
      </div>
      <Card className="divide-y divide-line">
        {ATTRIBUTES.map((a) => (
          <ScoreRow key={a} attr={a} items={items} />
        ))}
      </Card>
      <p className="mt-3 text-sm text-muted">Scores run 1 to 10 against today's popular frames. Tap a score to see how sure we are.</p>
    </section>
  );
}

function ScoreRow({ attr, items }: { attr: Attribute; items: ProfiledRacket[] }) {
  const [open, setOpen] = React.useState(false);
  const scores = items.map((x) => x.profile.scores.find((s) => s.key === attr)!);
  const pct = (v: number) => ((v - 1) / 9) * 100;
  const [lo, hi] = ATTRIBUTE_ENDS[attr];
  // A dot is 24 px on a ~310 px track, so scores less than about a point apart would overlap: those dots
  // are stacked above and below the line instead, so none hides another.
  const LIFT = [0, -17, 17];
  const offsets = scores.map((s, i) => LIFT[scores.slice(0, i).filter((o) => Math.abs(o.score - s.score) < 0.9).length] ?? 0);
  const panel = `why-${attr}`;
  return (
    <div className="px-4 pb-4 pt-2 sm:px-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[1.0625rem] font-semibold leading-tight">{ATTRIBUTE_LABEL[attr]}</h3>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={panel} className="-mr-2 flex min-h-11 items-center gap-3 rounded-xl px-2 text-[0.9375rem] tabular">
          {scores.map((s, i) => (
            <span key={i} className="flex items-center gap-1.5">
              <SlotDot slot={i} size="sm" hollow={s.confidence === "estimate"} />
              <span className="font-semibold">{s.score.toFixed(1)}</span>
            </span>
          ))}
        </button>
      </div>
      <div className={cn("relative mx-3.5 mt-1", offsets.some((o) => o !== 0) ? "h-[3.75rem]" : "h-7")} role="img" aria-label={items.map((x, i) => `${x.racket.model}: ${scores[i].score.toFixed(1)} out of 10, ${CONFIDENCE_LABEL[scores[i].confidence].toLowerCase()}`).join("; ")}>
        <div className="absolute -inset-x-3.5 top-1/2 h-1 -translate-y-1/2 rounded-full bg-surface-2" />
        {[25, 50, 75].map((t) => (
          <div key={t} className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-line" style={{ left: `${t}%` }} aria-hidden />
        ))}
        {scores.map((s, i) => (
          <div
            key={i}
            className="absolute top-1/2 transition-[left] duration-500 ease-spring"
            style={{ left: `${pct(s.score)}%`, transform: `translate(-50%, calc(-50% + ${offsets[i]}px))`, zIndex: 3 - i }}
          >
            <SlotDot slot={i} hollow={s.confidence === "estimate"} />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between gap-4 text-xs text-muted" aria-hidden>
        <span>{lo}</span>
        <span>{hi}</span>
      </div>
      {open && (
        <ul id={panel} className="grow-down mt-3 space-y-2 border-t border-line pt-3 text-sm leading-snug text-muted">
          {scores.map((s, i) => (
            <li key={i} className="flex items-start gap-2">
              <SlotDot slot={i} size="sm" hollow={s.confidence === "estimate"} />
              <span>
                <span className="font-medium text-ink">{items[i].racket.model}</span>: {CONFIDENCE_LABEL[s.confidence]}
                {s.sources > 0 ? ` (${s.sources} source${s.sources === 1 ? "" : "s"} rated it ${s.ratings.join(", ")} out of 5, blended with specs)` : " (no player has described this yet)"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Which one suits me? ────────────────────────────────────────────────────

const WANTS: Array<{ key: Attribute; label: string }> = [
  { key: "power", label: "Free power" },
  { key: "control", label: "Control" },
  { key: "spin", label: "More spin" },
  { key: "comfort", label: "Easy on my arm" },
  { key: "feel", label: "Feeling the ball" },
  { key: "manoeuvrability", label: "Quick hands at net" },
  { key: "stability", label: "Holding up to big hitters" },
  { key: "forgiveness", label: "Forgiving on mishits" },
];

function SuitsYou({ items }: { items: ProfiledRacket[] }) {
  const [wants, setWants] = React.useState<Attribute[]>([]);
  const toggle = (a: Attribute) => setWants((w) => (w.includes(a) ? w.filter((x) => x !== a) : w.length >= 3 ? [...w.slice(1), a] : [...w, a]));
  const fit = fitFor(
    items.map((x) => x.profile),
    wants,
  );
  const name = (id: number) => items.find((x) => x.racket.id === id)!.racket;
  const slotOf = (id: number) => items.findIndex((x) => x.racket.id === id);
  const close = fit.length >= 2 && fit[0].fit - fit[1].fit < CLOSE_CALL;
  return (
    <section aria-labelledby="suits">
      <h2 id="suits" className="display text-[1.75rem] leading-tight sm:text-4xl">
        Which one suits you?
      </h2>
      <p className="mt-1.5 text-[1.0625rem] leading-snug text-muted">Pick up to three things that matter most in your game.</p>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="What matters to you">
        {WANTS.map((w) => (
          <Chip key={w.key} selected={wants.includes(w.key)} onClick={() => toggle(w.key)}>
            {w.label}
          </Chip>
        ))}
      </div>
      {fit.length > 0 && (
        <Card className="mt-4 p-5" aria-live="polite">
          <p className="text-[1.0625rem] leading-snug">
            {close ? (
              <>
                <strong>Too close to call</strong> on what you picked: {fit.slice(0, 2).map((f) => name(f.racketId).model).join(" and ")} are within half a point. Demo both
                if you can.
              </>
            ) : (
              <>
                On what you picked, the <strong>{name(fit[0].racketId).brand} {name(fit[0].racketId).model}</strong> fits best.
              </>
            )}
          </p>
          <ul className="mt-4 space-y-3">
            {fit.map((f) => (
              <li key={f.racketId} className="flex items-center gap-3 text-[0.9375rem]">
                <SlotDot slot={slotOf(f.racketId)} size="sm" />
                <span className="min-w-0 flex-1 truncate">{name(f.racketId).model}</span>
                <span className="h-1 w-20 overflow-hidden rounded-full bg-surface-2 sm:w-40" aria-hidden>
                  <span className="block h-full rounded-full bg-ink" style={{ width: `${((f.fit - 1) / 9) * 100}%` }} />
                </span>
                <span className="w-9 text-right font-semibold tabular">{f.fit.toFixed(1)}</span>
              </li>
            ))}
          </ul>
          {fit.some((f) => f.estimated > 0) && (
            <p className="mt-4 flex gap-2 text-sm leading-snug text-muted">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> Part of this rests on specs alone, because no player has described that yet. Treat it as a rough guide.
            </p>
          )}
        </Card>
      )}
    </section>
  );
}

// ─── Specs ──────────────────────────────────────────────────────────────────

const HoloRacket = React.lazy(() => import("@/components/holo/HoloRacket"));

/** Every frame in 3D, side by side. three.js only downloads once this scrolls near the screen. */
function InThreeD({ items }: { items: ProfiledRacket[] }) {
  const ref = React.useRef<HTMLElement>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section ref={ref} aria-labelledby="in3d">
      <h2 id="in3d" className="display text-[1.75rem] leading-tight sm:text-4xl">
        See them in 3D
      </h2>
      <p className="mt-1.5 text-[1.0625rem] leading-snug text-muted">Drag any frame to spin it. Shapes and colors are drawn from published specs and photos.</p>
      <div className={cn("mt-4 grid gap-2 sm:gap-3", items.length === 1 ? "grid-cols-1" : items.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
        {items.map((x, i) => (
          <div key={x.racket.id} className="min-w-0 rounded-3xl bg-surface p-2.5 sm:p-4">
            <p className="flex min-h-9 items-start gap-2 px-1 text-sm font-semibold leading-tight sm:text-[1.0625rem]">
              <SlotDot slot={i} size="sm" />
              <span className="min-w-0 break-words">{x.racket.model}</span>
            </p>
            <div className={cn("sm:h-[22rem]", items.length === 3 ? "h-[12rem]" : "h-[15rem]")}>
              {near && (
                <React.Suspense fallback={null}>
                  <Holo r={x.racket} />
                </React.Suspense>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Holo({ r }: { r: CatalogRacket }) {
  // Stable props, so a refetch doesn't rebuild the 3D scene.
  const racket = React.useMemo(() => ({ brand: r.brand, model: r.model, beamWidth: r.beamWidth }), [r.brand, r.model, r.beamWidth]);
  const specs = React.useMemo(() => ({ headSize: r.headSize, pattern: r.stringPattern }), [r.headSize, r.stringPattern]);
  return <HoloRacket compact showLabels={false} showHint={false} className="h-full" racket={racket} specs={specs} />;
}

function SpecsTable({ items }: { items: ProfiledRacket[] }) {
  const measured = items.some((x) => x.profile.specs.measuredBy);
  const rows: Array<[string, (x: ProfiledRacket) => React.ReactNode]> = [
    ["Head size", (x) => (x.racket.headSize ? `${x.racket.headSize} in²` : "—")],
    ["String pattern", (x) => x.racket.stringPattern ?? "—"],
    ["Weight, unstrung (listed)", (x) => (x.racket.weightUnstrung ? `${x.racket.weightUnstrung} g` : "—")],
    ["Weight, strung", (x) => <Measured v={`${x.profile.specs.strungWeight.value} g`} m={x.profile.specs.strungWeight.measured} />],
    ["Swingweight, strung", (x) => <Measured v={String(x.profile.specs.swingweight.value)} m={x.profile.specs.swingweight.measured} />],
    ["Balance", (x) => (x.profile.specs.balanceCm ? <Measured v={`${x.profile.specs.balanceCm} cm`} m /> : x.racket.balance ?? "—")],
    ["Stiffness", (x) => <Measured v={`RA ${x.profile.specs.ra.value}`} m={x.profile.specs.ra.measured} listed />],
    ["Beam", (x) => x.racket.beamWidth ?? "—"],
    ["Tension range", (x) => (x.racket.recTensionMin && x.racket.recTensionMax ? `${x.racket.recTensionMin}–${x.racket.recTensionMax} lbs` : "—")],
  ];
  return (
    <section aria-labelledby="specs">
      <h2 id="specs" className="display mb-4  text-[1.75rem] leading-tight sm:text-4xl">
        Specs side by side
      </h2>
      <div className="overflow-x-auto rounded-3xl bg-surface">
        <table className="w-full min-w-[20rem] text-[0.8125rem] sm:text-[0.9375rem]">
          <thead>
            <tr className="border-b border-line text-left">
              <th scope="col" className="sticky left-0 bg-surface px-4 py-3.5 font-medium text-muted sm:px-5">
                <span className="sr-only">Spec</span>
              </th>
              {items.map((x, i) => (
                <th key={x.racket.id} scope="col" className="px-2 py-3.5 align-top font-semibold sm:px-3">
                  <span className="flex flex-col gap-1.5 leading-tight sm:flex-row sm:items-center sm:gap-2">
                    <SlotDot slot={i} size="sm" />
                    <span>{x.racket.model}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(([label, cell]) => (
              <tr key={label}>
                <th scope="row" className="sticky left-0 bg-surface py-3 pl-4 pr-2 text-left font-normal text-muted sm:px-5">
                  {label}
                </th>
                {items.map((x) => (
                  <td key={x.racket.id} className="whitespace-nowrap px-2 py-3 font-semibold tabular sm:px-3">
                    {cell(x)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm leading-snug text-muted">
        {measured ? "✓ measured by Tennis Warehouse (weight and swingweight strung). " : ""}≈ estimated by 10IS from the maker's listed weight and balance. Everything else is the maker's listed spec.
      </p>
    </section>
  );
}

function Measured({ v, m, listed }: { v: string; m: boolean; listed?: boolean }) {
  return (
    <span>
      {!m && !listed ? "≈ " : ""}
      {v}
      {m && (
        <span className="ml-1 text-xs font-normal text-muted" title="Measured by Tennis Warehouse">
          ✓
        </span>
      )}
    </span>
  );
}

// ─── How it plays, in words ─────────────────────────────────────────────────

function HowItPlays({ items }: { items: ProfiledRacket[] }) {
  return (
    <section aria-labelledby="plays">
      <h2 id="plays" className="display mb-4  text-[1.75rem] leading-tight sm:text-4xl">
        How each one plays
      </h2>
      <div className={cn("grid items-start gap-3", items.length === 2 && "md:grid-cols-2", items.length === 3 && "lg:grid-cols-3")}>
        {items.map((x, i) => (
          <PlayCard key={x.racket.id} x={x} slot={i} others={items.map((o) => o.racket.id)} narrow={items.length === 3} />
        ))}
      </div>
    </section>
  );
}

function SourceRefs({ line, profile }: { line: PlayLine; profile: RacketProfile }) {
  if (line.estimated)
    return (
      <span className="ml-1 whitespace-nowrap text-sm text-muted">(estimated from specs)</span>
    );
  return (
    <>
      {line.sources.map((id) => {
        const n = profile.sources.findIndex((s) => s.id === id) + 1;
        return n > 0 ? (
          <a
            key={id}
            href={`#src-${profile.racketId}-${id}`}
            onClick={() => document.getElementById(`src-${profile.racketId}-${id}`)?.closest("details")?.setAttribute("open", "")}
            className="ml-0.5 align-super text-[0.6875rem] font-semibold text-muted hover:text-ink"
            aria-label={`Source ${n}`}
          >
            [{n}]
          </a>
        ) : null;
      })}
    </>
  );
}

function PlayCard({ x, slot, others, narrow }: { x: ProfiledRacket; slot: number; others: number[]; narrow: boolean }) {
  const { racket: r, profile: p } = x;
  const rows: Array<[string, PlayLine]> = [
    ["Contact", p.plays.contact],
    ["Feedback and vibration", p.plays.feedback],
    ["How it swings", p.plays.swing],
    ["Forgiveness", p.plays.forgiveness],
  ];
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start gap-3">
        <SlotDot slot={slot} />
        <div className="min-w-0">
          <p className="text-[0.9375rem] leading-snug text-muted">{r.brand}</p>
          <h3 className="display text-[1.375rem] leading-tight">{r.model}</h3>
          <p className="mt-1 text-sm leading-snug text-muted">
            {COVERAGE_LABEL[p.coverage]} · {p.playSources} source{p.playSources === 1 ? "" : "s"} describe playing it
          </p>
        </div>
      </div>

      {p.coverage === "limited" && (
        <p className="mt-4 flex gap-2 text-sm leading-snug text-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          Little independent player data exists for this frame yet, so most of what you see here is estimated from its specs. We'll update it as reviews appear.
        </p>
      )}

      <dl className="mt-5 space-y-4">
        {rows.map(([label, line]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-[0.9375rem] leading-relaxed">
              {line.text}
              <SourceRefs line={line} profile={p} />
            </dd>
          </div>
        ))}
      </dl>

      <div className={cn("mt-5 grid gap-5 border-t border-line pt-5", narrow ? "sm:grid-cols-2 lg:grid-cols-1" : "sm:grid-cols-2")}>
        <FitList title="Great if…" lines={p.greatIf} profile={p} />
        <FitList title="Skip if…" lines={p.skipIf} profile={p} />
      </div>

      {p.maker && (
        <div className="mt-5 border-t border-line pt-5">
          <p className="text-[0.9375rem] font-semibold">{p.maker.label}</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[0.9375rem] leading-relaxed text-muted">
            {p.maker.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs leading-snug text-muted">
            The maker's own words, not a review. No maker's description is used in any score, this one included.
          </p>
        </div>
      )}

      {p.similar.length > 0 && (
        <div className="mt-5 border-t border-line pt-5">
          <p className="text-[0.9375rem] font-semibold">Plays a lot like</p>
          <ul className="mt-2.5 flex flex-wrap gap-2">
            {p.similar.map((s) => (
              <li key={s.racketId}>
                {others.includes(s.racketId) ? (
                  <span className="inline-flex min-h-11 items-center text-sm text-muted">
                    {s.brand} {s.model} (on this page)
                  </span>
                ) : (
                  <Link
                    href={`/rackets/compare?ids=${swapIn(others, p.racketId, s.racketId).join(",")}`}
                    className="inline-flex min-h-11 items-center rounded-full bg-surface-2 px-4 text-sm font-medium hover:bg-line"
                  >
                    {s.brand} {s.model}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {p.sources.length > 0 && (
        <details className="group mt-5 border-t border-line pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[0.9375rem] font-semibold [&::-webkit-details-marker]:hidden">
            Sources ({p.sources.length}) <span className="text-muted group-open:hidden">· show</span>
          </summary>
          <ol className="mt-1 space-y-4">
            {p.sources.map((s, i) => (
              <li key={s.id} id={`src-${p.racketId}-${s.id}`} className="text-sm leading-relaxed">
                <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-start gap-1 font-medium text-ink hover:underline">
                  [{i + 1}] {s.site}
                  {s.date ? `, ${s.date}` : ""}
                  <ExternalLink className="mt-0.5 size-3 shrink-0" />
                </a>
                <p className="mt-0.5 text-muted">{s.summary}</p>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted">Summaries are in our own words. {p.gathered ? `Gathered ${p.gathered}.` : ""}</p>
        </details>
      )}
      {p.notes && p.coverage !== "full" && <p className="mt-3 text-xs leading-relaxed text-muted">{p.notes}</p>}
    </Card>
  );
}

/**
 * Puts a similar frame next to the card it was suggested from: added if there's room, otherwise it takes the
 * last slot that isn't that card. Already compared → same view.
 */
function swapIn(ids: number[], from: number, add: number): number[] {
  if (ids.includes(add)) return ids;
  if (ids.length < MAX) return [...ids, add];
  const at = ids.lastIndexOf(ids.filter((id) => id !== from).at(-1)!);
  return ids.map((id, i) => (i === at ? add : id));
}

function FitList({ title, lines, profile }: { title: string; lines: PlayLine[]; profile: RacketProfile }) {
  if (!lines.length) return null;
  return (
    <div>
      <p className="text-[0.9375rem] font-semibold">{title}</p>
      <ul className="mt-1.5 space-y-2 text-[0.9375rem] leading-relaxed">
        {lines.map((l) => (
          <li key={l.text}>
            {l.text}
            <SourceRefs line={l} profile={profile} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Method() {
  return (
    <Rows>
      <MoreRow title="How these scores work">
        <ul className="max-w-3xl list-disc space-y-2 pl-4 text-[0.9375rem] leading-relaxed text-muted">
          <li>We read public reviews and player discussion (Tennis Warehouse playtests, Tennisnerd, Reddit r/10s, Talk Tennis and YouTube reviews) and note what each says about each trait.</li>
          <li>Specs give a second, rough estimate. Measured specs come first; otherwise we use the maker's listed specs.</li>
          <li>The score blends the two, leaning on the reviews the more of them there are. With no reviews it's the spec estimate, shown as a hollow dot.</li>
          <li>Every frame goes through the same formula. 10IS is made by Hevini Sporting, and Hevini's Solution 1 gets no special treatment: its maker notes are shown labeled and never scored.</li>
          <li>No brand pays to be here, and nothing on this page is for sale.</li>
        </ul>
      </MoreRow>
    </Rows>
  );
}

// ─── Picker ─────────────────────────────────────────────────────────────────

function RacketPicker({
  open,
  onOpenChange,
  catalog,
  summaries,
  exclude,
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  catalog: CatalogRacket[];
  summaries: ProfileSummary[];
  exclude: number[];
  onPick: (r: CatalogRacket) => void;
}) {
  const [q, setQ] = React.useState("");
  React.useEffect(() => {
    if (!open) setQ("");
  }, [open]);
  const coverage = React.useMemo(() => new Map(summaries.map((s) => [s.racketId, s.coverage])), [summaries]);
  const list = React.useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return catalog
      .filter((r) => !exclude.includes(r.id) && terms.every((t) => `${r.brand} ${r.model}`.toLowerCase().includes(t)))
      // Plain A–Z by brand and model: no brand goes first.
      .sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`));
  }, [catalog, q, exclude]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Pick a racket" description="Any of the catalog's frames. Ones with a play profile have player reviews behind them.">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <ClearInput value={q} onClear={() => setQ("")} onChange={(e) => setQ(e.target.value)} placeholder="Search brand or model" className="pl-11" aria-label="Search rackets" autoFocus enterKeyHint="search" />
      </div>
      <ul className="mt-3 divide-y divide-line">
        {list.slice(0, 60).map((r) => {
          const c = coverage.get(r.id);
          return (
            <li key={r.id}>
              <button type="button" onClick={() => onPick(r)} className="flex w-full items-center gap-3 py-3 text-left hover:text-ink">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-muted">{r.brand}</span>
                  <span className="block text-[1.0625rem] font-medium leading-snug">{r.model}</span>
                </span>
                {c && c !== "limited" ? <span className="text-sm font-medium">Play profile</span> : <span className="text-sm text-muted">Specs only</span>}
              </button>
            </li>
          );
        })}
        {list.length === 0 && <li className="py-6 text-center text-sm text-muted">No racket matches “{q}”.</li>}
        {list.length > 60 && <li className="py-3 text-center text-xs text-muted">Keep typing to narrow {list.length} frames.</li>}
      </ul>
    </Sheet>
  );
}
