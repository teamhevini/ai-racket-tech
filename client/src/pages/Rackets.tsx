import * as React from "react";
import { RacketForm } from "@/features/RacketForm";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Briefcase, Columns3, Lock, Search } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { OpenArrow, Tilt } from "@/components/motion";
import { ClearInput, Select } from "@/components/ui/field";
import { Rows } from "@/components/ui/rows";
import { LinkRow } from "@/pages/Tools";
import { Badge, Card, Chip, EmptyState, PageHeader, Skeleton } from "@/components/ui/surface";
import { Sheet } from "@/components/ui/sheet";
import { useMe } from "@/hooks/use-me";
import type { CatalogRacket } from "@/lib/types";
import { stringGuidance } from "@shared/string-guidance";
import { racketPath } from "@shared/seo-paths";
import { sourceTitle } from "@shared/racket-faq";
import { COMPANY_URL } from "@shared/contact";
import { cn } from "@/lib/utils";

type Sort = "featured" | "name" | "stiffness" | "weight" | "head";

const isFeatured = (r: CatalogRacket) => r.brand === "Hevini" || r.model.includes("Defyer");

function brandOrder(a: string, b: string) {
  if (a === "Hevini") return -1;
  if (b === "Hevini") return 1;
  if (a === "Wilson") return -1;
  if (b === "Wilson") return 1;
  return a.localeCompare(b);
}


export default function Rackets() {
  const { signedIn } = useMe();
  const { data = [], isLoading, error, refetch } = useQuery<CatalogRacket[]>({
    queryKey: ["/api/rackets/search"],
    staleTime: 10 * 60_000,
  });
  const [query, setQuery] = React.useState("");
  const [brand, setBrand] = React.useState<string | null>(null);
  const [sort, setSort] = React.useState<Sort>("featured");
  const [selected, setSelected] = React.useState<CatalogRacket | null>(null);
  const [addToBag, setAddToBag] = React.useState<CatalogRacket | null>(null);

  const brands = React.useMemo(
    () => Array.from(new Set(data.map((r) => r.brand))).sort(brandOrder),
    [data],
  );

  const filtered = React.useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list = data.filter(
      (r) =>
        (!brand || r.brand === brand) &&
        terms.every((t) => `${r.brand} ${r.model} ${r.stringPattern ?? ""}`.toLowerCase().includes(t)),
    );
    const num = (v: number | null) => (v == null ? Number.POSITIVE_INFINITY : v);
    list = [...list].sort((a, b) => {
      switch (sort) {
        case "name":
          return `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`);
        case "stiffness":
          return num(a.stiffnessRa) - num(b.stiffnessRa);
        case "weight":
          return num(a.weightUnstrung) - num(b.weightUnstrung);
        case "head":
          return num(a.headSize) - num(b.headSize);
        default:
          return brandOrder(a.brand, b.brand) || Number(isFeatured(b)) - Number(isFeatured(a)) || a.model.localeCompare(b.model);
      }
    });
    return list;
  }, [data, query, brand, sort]);

  // The whole catalog is open to everyone, signed in or not, on every plan.
  const visible = filtered;

  return (
    <Page>
      <PageHeader
        eyebrow="Racket catalog"
        title={
          <>
            {data.length > 0 ? data.length : "140+"} frames, <em>decoded</em>
          </>
        }
        description="Head size, pattern and weight for each frame, stiffness and tension range where we found them, and what to string it with."
        action={
          <Button asChild variant="secondary">
            <Link href="/rackets/compare">
              <Columns3 /> Compare how they play
            </Link>
          </Button>
        }
      />

      <div className="edge-under z-20 -mx-4 mb-2 space-y-3 py-3 sm:-mx-6">
        <div className="flex gap-2 px-4 sm:px-6">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-4 z-10 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <ClearInput
              value={query}
              onClear={() => setQuery("")}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search brand, model or pattern"
              className="bg-surface pl-11"
              aria-label="Search rackets"
              enterKeyHint="search"
            />
          </div>
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 sm:px-6 lg:flex-wrap" role="group" aria-label="Filter by brand">
          <Chip selected={!brand} onClick={() => setBrand(null)} className="shrink-0">
            All
          </Chip>
          {brands.map((b) => (
            <Chip key={b} selected={brand === b} onClick={() => setBrand(brand === b ? null : b)} className="shrink-0">
              {b}
            </Chip>
          ))}
        </div>
      </div>

      <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
        <p className="text-[0.9375rem] text-muted">
          {visible.length > 0 && (
            <>
              {filtered.length} racket{filtered.length === 1 ? "" : "s"}
            </>
          )}
        </p>
        <div className="w-[8.75rem] shrink-0 sm:w-44">
          <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort rackets" className="h-11 bg-transparent pl-3 text-right text-[0.9375rem] font-medium">
            <option value="featured">Featured</option>
            <option value="name">A–Z</option>
            <option value="stiffness">Softest first</option>
            <option value="weight">Lightest first</option>
            <option value="head">Smallest head</option>
          </Select>
        </div>
      </div>

      {isLoading && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading rackets">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-3xl" />
          ))}
        </div>
      )}

      {error && (
        <EmptyState title="Couldn't load the catalog" body={(error as Error).message} action={<Button variant="secondary" onClick={() => refetch()}>Try again</Button>} />
      )}

      {!isLoading && !error && filtered.length === 0 && (
        <EmptyState
          icon={<Search />}
          title="No rackets match"
          body="Try a different spelling or clear the brand filter. You can still add any racket to your bag by hand."
          action={
            <Button variant="secondary" onClick={() => { setQuery(""); setBrand(null); }}>
              Clear filters
            </Button>
          }
        />
      )}

      {visible.length > 0 && (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((r, i) => (
              <li key={r.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                <RacketCard racket={r} onOpen={() => setSelected(r)} />
              </li>
            ))}
          </ul>
        </>
      )}

      <RacketSheet
        racket={selected}
        signedIn={signedIn}
        onClose={() => setSelected(null)}
        onAddToBag={(r) => {
          setSelected(null);
          setAddToBag(r);
        }}
      />
      <RacketForm open={!!addToBag} onOpenChange={(v) => !v && setAddToBag(null)} initial={addToBag} />
    </Page>
  );
}

/** Soft to stiff on one line. The number is always beside it, so the bar stays one color. */
export function StiffnessBar({ ra }: { ra: number | null }) {
  if (ra == null) return null;
  // RA 50 (very soft) → 75 (very stiff)
  const pct = Math.max(4, Math.min(100, ((ra - 50) / 25) * 100));
  return (
    <div>
      <div className="flex items-baseline justify-between text-[0.9375rem]">
        <span className="text-muted">Stiffness</span>
        <span className="font-semibold tabular">RA {ra}</span>
      </div>
      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className="h-full rounded-full bg-ink" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-muted" aria-hidden>
        <span>Soft</span>
        <span>Stiff</span>
      </div>
    </div>
  );
}

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-[0.9375rem] font-semibold tabular">{value ?? "—"}</dd>
    </div>
  );
}

/** Name, the published specs, and three quiet ways on. A tap anywhere else opens the details. */
function RacketCard({ racket: r, onOpen }: { racket: CatalogRacket; onOpen?: () => void }) {
  const own = r.brand === "Hevini";
  return (
    <Tilt max={4} className="h-full will-change-auto">
      <Card className={cn("flex h-full flex-col p-5 pb-2 text-left", onOpen && "lift")}>
        <button type="button" onClick={onOpen} disabled={!onOpen} className="flex flex-1 flex-col rounded-xl text-left" aria-label={`${r.brand} ${r.model} details`}>
          <div className="flex w-full items-baseline justify-between gap-3 text-[0.9375rem] text-muted">
            <p>{r.brand}</p>
            <p className="capitalize">{r.level}</p>
          </div>
          <h3 className="display mt-0.5 text-[1.375rem] leading-tight">{r.model}</h3>
          {own ? <Badge className="mt-2 self-start">Our own brand</Badge> : isFeatured(r) && <Badge className="mt-2 self-start">Featured</Badge>}
          <dl className="mt-auto grid w-full grid-cols-3 gap-x-3 gap-y-3 pt-4">
            <Spec label="Head" value={r.headSize ? `${r.headSize} in²` : null} />
            <Spec label="Pattern" value={r.stringPattern} />
            <Spec label="Weight" value={r.weightUnstrung ? `${r.weightUnstrung} g` : null} />
            <Spec label="Balance" value={r.balance} />
            <Spec label="Tension" value={r.recTensionMin && r.recTensionMax ? `${r.recTensionMin}–${r.recTensionMax}` : null} />
            <Spec label="Beam" value={r.beamWidth} />
          </dl>
          <div className="mt-4 w-full">
            <StiffnessBar ra={r.stiffnessRa} />
          </div>
        </button>
        {onOpen && (
          <div className="mt-2 flex items-center justify-between text-[0.9375rem] font-medium">
            <Link href={`/setup?racketId=${r.id}`} className="inline-flex min-h-11 items-center gap-1">
              Get a setup <OpenArrow />
            </Link>
            <span className="flex gap-1 text-muted">
              <Link href={racketPath(r)} className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 hover:text-ink">
                Specs
              </Link>
              <Link href={`/rackets/compare?ids=${r.id}`} aria-label={`Compare the ${r.brand} ${r.model}`} className="-mr-2 inline-flex min-h-11 items-center px-2 hover:text-ink">
                Compare
              </Link>
            </span>
          </div>
        )}
      </Card>
    </Tilt>
  );
}

function RacketSheet({
  racket: r,
  signedIn,
  onClose,
  onAddToBag,
}: {
  racket: CatalogRacket | null;
  signedIn: boolean;
  onClose: () => void;
  onAddToBag: (r: CatalogRacket) => void;
}) {
  const guidance = r ? stringGuidance(r.stiffnessRa, r.headSize) : [];
  const specs = r
    ? [
        { label: "Head size", value: r.headSize ? `${r.headSize} in²` : null },
        { label: "Weight (unstrung)", value: r.weightUnstrung ? `${r.weightUnstrung} g` : null },
        { label: "String pattern", value: r.stringPattern },
        { label: "Beam width", value: r.beamWidth },
        { label: "Balance", value: r.balance },
        { label: "Tension range", value: r.recTensionMin && r.recTensionMax ? `${r.recTensionMin}–${r.recTensionMax} lbs` : null },
        { label: "Year", value: r.year ? String(r.year) : null },
      ].filter((s) => s.value)
    : [];

  return (
    <Sheet
      open={!!r}
      onOpenChange={(v) => !v && onClose()}
      title={r ? r.model : ""}
      description={r ? `${r.brand}${r.level ? ` · ${r.level[0].toUpperCase()}${r.level.slice(1)}` : ""}` : undefined}
      footer={
        r && (
          <div className="flex flex-col gap-2">
            <Button asChild size="lg" className="w-full">
              <Link href={`/setup?racketId=${r.id}`} onClick={onClose}>
                Get a string setup for this racket <ArrowRight />
              </Link>
            </Button>
            {signedIn && (
              <Button variant="secondary" size="lg" className="w-full" onClick={() => onAddToBag(r)}>
                <Briefcase /> Add one to my bag
              </Button>
            )}
          </div>
        )
      }
    >
      {r && (
        <div className="space-y-8">
          <div className="divide-y divide-line">
            <dl className="divide-y divide-line">
              {specs.map((s) => (
                <div key={s.label} className="flex min-h-11 items-center justify-between gap-4 py-2.5 text-[0.9375rem]">
                  <dt className="text-muted">{s.label}</dt>
                  <dd className="text-right font-semibold tabular">{s.value}</dd>
                </div>
              ))}
            </dl>
            {r.stiffnessRa != null && (
              <div className="pt-3">
                <StiffnessBar ra={r.stiffnessRa} />
              </div>
            )}
          </div>
          {guidance.length > 0 && (
            <section>
              <h3 className="text-[1.0625rem] font-semibold">What to string it with</h3>
              <ul className="mt-1 divide-y divide-line">
                {guidance.map((g) => (
                  <li key={g.type} className="py-3 text-[0.9375rem]">
                    <p className="font-medium">{g.type}</p>
                    <p className="mt-0.5 leading-relaxed text-muted">{g.reason}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Rows className="bg-surface-2">
            <LinkRow href={racketPath(r)} onClick={onClose} title="Full specs and tension guide" />
            <LinkRow href={`/rackets/compare?ids=${r.id}`} onClick={onClose} title="Compare it with another racket" />
            {r.brand === "Hevini" && r.model === "Solution 1" && <LinkRow external href={COMPANY_URL} title="Get the Hevini Solution 1" />}
            {r.sourceUrl && <LinkRow external href={r.sourceUrl} title={sourceTitle(r.sourceUrl)} />}
          </Rows>
          {!signedIn && (
            <p className="flex gap-2 text-sm leading-relaxed text-muted">
              <Lock className="mt-1 size-3.5 shrink-0" aria-hidden />
              <span>
                <Link href="/signup" className="font-medium text-ink underline underline-offset-2">Join free</Link> to keep this racket in your bag and track restrings.
              </span>
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
