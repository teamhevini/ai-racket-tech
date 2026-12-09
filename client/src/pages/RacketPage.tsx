import * as React from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ExternalLink, MapPin } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, Skeleton } from "@/components/ui/surface";
import { useDocumentTitle } from "@/hooks/use-document-title";
import type { CatalogRacket } from "@/lib/types";
import { leadingId } from "@shared/seo-paths";
import { racketFaq, racketSpecs } from "@shared/racket-faq";
import { stringGuidance } from "@shared/string-guidance";
import { StiffnessBar } from "@/pages/Rackets";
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
    <div ref={ref} className="mt-8 h-[20rem] sm:h-[24rem]">
      {near && (
        <React.Suspense fallback={null}>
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
      <Page narrow>
        <Skeleton className="h-64 rounded-3xl" />
      </Page>
    );
  }

  const specs = racketSpecs(r);
  const qa = racketFaq(r);
  const guidance = stringGuidance(r.stiffnessRa, r.headSize);

  return (
    <Page narrow>
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
        <Link href="/rackets" className="hover:text-ink">
          Rackets
        </Link>{" "}
        / <span className="text-ink">{name}</span>
      </nav>
      <header className="mb-6">
        <p className="eyebrow mb-2">{r.brand}</p>
        <h1 className="display text-[2.5rem] leading-[1] sm:text-6xl">{r.model}</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted">Specs and string tension for the {name}, and what to string it with.</p>
      </header>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {specs.map(([label, value]) => (
          <div key={label} className="rounded-xl bg-surface px-3.5 py-3 shadow-card ring-1 ring-line">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        <StiffnessBar ra={r.stiffnessRa} />
      </div>
      {r.recTensionMin && r.recTensionMax ? (
        <Link
          href={`/tools/string-tension?min=${r.recTensionMin}&max=${r.recTensionMax}`}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          Work out your exact tension for it <ArrowRight className="size-4" />
        </Link>
      ) : null}

      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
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

      <RacketIn3D key={r.id} r={r} />

      <PlayProfile key={`p${r.id}`} racket={r} />

      {guidance.length > 0 && (
        <section className="mt-10">
          <h2 className="eyebrow mb-3">What to string it with</h2>
          <ul className="space-y-2">
            {guidance.map((g) => (
              <li key={g.type} className="rounded-xl border border-line p-3.5">
                <p className="text-sm font-semibold">{g.type}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-muted">{g.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {qa.length > 0 && (
        <section aria-labelledby="racket-faq" className="mt-10">
          <h2 id="racket-faq" className="display text-3xl">
            Questions
          </h2>
          <dl className="mt-4 space-y-5">
            {qa.map((x) => (
              <div key={x.q}>
                <dt className="font-semibold">{x.q}</dt>
                <dd className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{x.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <Card className="mt-10 flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-muted">Compare it with 140+ frames by stiffness, weight and head size in the full catalog.</p>
        <Button asChild variant="ghost" size="sm">
          <Link href="/rackets">
            All rackets <ArrowRight />
          </Link>
        </Button>
      </Card>
      {r.sourceUrl && (
        <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ExternalLink className="size-3.5" /> Manufacturer details
        </a>
      )}
    </Page>
  );
}
