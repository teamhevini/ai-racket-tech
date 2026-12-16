import * as React from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, MapPin } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { RacketDrawing } from "@/components/RacketDrawing";
import { Rows } from "@/components/ui/rows";
import { Skeleton } from "@/components/ui/surface";
import { useDocumentTitle } from "@/hooks/use-document-title";
import type { CatalogRacket } from "@/lib/types";
import { leadingId } from "@shared/seo-paths";
import { racketFaq, racketSpecs } from "@shared/racket-faq";
import { stringGuidance } from "@shared/string-guidance";
import { StiffnessBar } from "@/pages/Rackets";
import { Faq, LinkRow } from "@/pages/Tools";
import NotFound from "@/pages/not-found";
import { PlayProfile } from "@/features/PlayProfile";

const HoloRacket = React.lazy(() => import("@/components/holo/HoloRacket"));

/** The 3D frame, loaded only when it scrolls near the screen (three.js is a big download on 4G). */
function RacketIn3D({ r }: { r: CatalogRacket }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(false);
  // Stable props, so a background refetch doesn't rebuild the 3D scene.
  const racket = React.useMemo(() => ({ brand: r.brand, model: r.model, beamWidth: r.beamWidth }), [r.brand, r.model, r.beamWidth]);
  const specs = React.useMemo(() => ({ headSize: r.headSize, pattern: r.stringPattern }), [r.headSize, r.stringPattern]);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="h-[23rem] sm:h-[30rem] lg:sticky lg:top-24 lg:h-[min(42rem,calc(100dvh-8rem))]">
      {near && (
        <React.Suspense fallback={<div className="grid h-full place-items-center"><RacketDrawing className="h-[80%] text-ink/30" /></div>}>
          <HoloRacket
            compact
            showLabels={false}
            className="h-full"
            racket={racket}
            specs={specs}
          />
        </React.Suspense>
      )}
    </div>
  );
}

/**
 * A racket's public page: published specs, the recommended tension, what to string
 * it with, and one tap to a setup or a stringer. The server sends the same facts as
 * Product and FAQ structured data (server/seo/pages.ts).
 */
export default function RacketPage() {
  const { id: param } = useParams<{ id: string }>();
  const id = leadingId(param);
  const q = useQuery<CatalogRacket>({ queryKey: [`/api/rackets/${id}`], enabled: !!id, retry: false });
  const r = q.data;
  const name = r ? `${r.brand} ${r.model}` : "";
  useDocumentTitle(r ? `${name} specs & string tension${r.stringPattern ? ` (${r.stringPattern})` : ""} | 10IS` : null);

  if (!id || q.isError) return <NotFound />;
  if (!r) {
    return (
      <Page className="lg:grid lg:grid-cols-2 lg:gap-16">
        <Skeleton className="h-[23rem] rounded-3xl sm:h-[30rem] lg:h-[36rem]" />
        <div className="mt-6 space-y-4 lg:mt-16">
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-[3.25rem] rounded-full" />
          <Skeleton className="h-80 rounded-3xl" />
        </div>
      </Page>
    );
  }

  const specs = racketSpecs(r);
  const qa = racketFaq(r);
  const guidance = stringGuidance(r.stiffnessRa, r.headSize);

  return (
    <Page>
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link href="/rackets" className="inline-flex min-h-11 items-center hover:text-ink">
          Rackets
        </Link>{" "}
        / <span className="text-ink">{name}</span>
      </nav>

      {/* The racket first. On a wide screen it stays in view while the facts scroll past. */}
      <div className="lg:grid lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div>
          <RacketIn3D key={r.id} r={r} />
        </div>

        <div className="min-w-0 lg:pt-10">
          <header className="mt-4">
            <p className="text-[1.0625rem] text-muted">{r.brand}</p>
            <h1 className="display text-[2.75rem] leading-[1.02] tracking-[-0.035em] sm:text-6xl">{r.model}</h1>
            <p className="mt-3 text-[1.0625rem] leading-snug text-muted">Specs and string tension for the {name}, and what to string it with.</p>
          </header>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg">
              <Link href={`/setup?racketId=${r.id}`}>
                Get a free string setup for it <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/stringers">
                <MapPin /> Find a stringer near me
              </Link>
            </Button>
          </div>

          <div className="mt-10 divide-y divide-line overflow-hidden rounded-3xl bg-surface">
            <dl className="divide-y divide-line">
              {specs
                .filter(([label]) => label !== "Stiffness")
                .map(([label, value]) => (
                  <div key={label} className="flex min-h-[3.25rem] items-center justify-between gap-4 px-4 py-2.5 sm:px-5">
                    <dt className="text-[0.9375rem] text-muted">{label}</dt>
                    <dd className="text-right text-[1.0625rem] font-semibold tabular">{value}</dd>
                  </div>
                ))}
            </dl>
            {r.stiffnessRa != null && (
              <div className="px-4 py-4 sm:px-5">
                <StiffnessBar ra={r.stiffnessRa} />
              </div>
            )}
            {r.recTensionMin && r.recTensionMax ? (
              <ul>
                <LinkRow href={`/tools/string-tension?min=${r.recTensionMin}&max=${r.recTensionMax}`} title="Work out your exact tension for it" />
              </ul>
            ) : null}
          </div>

          <PlayProfile key={`p${r.id}`} racket={r} />

          {guidance.length > 0 && (
            <section className="mt-12">
              <h2 className="display mb-4  text-[1.375rem] leading-tight sm:text-3xl">What to string it with</h2>
              <ul className="divide-y divide-line rounded-3xl bg-surface">
                {guidance.map((g) => (
                  <li key={g.type} className="px-4 py-4 sm:px-5">
                    <p className="text-[1.0625rem] font-semibold">{g.type}</p>
                    <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{g.reason}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {qa.length > 0 && <Faq id="racket-faq" items={qa} />}

          <Rows className="mt-12">
            <LinkRow href="/rackets" title="All rackets" note="Compare it with 140+ frames by stiffness, weight and head size in the full catalog." />
            {r.sourceUrl && <LinkRow external href={r.sourceUrl} title="Manufacturer details" />}
          </Rows>
        </div>
      </div>
    </Page>
  );
}
