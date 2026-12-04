import * as React from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Page } from "@/components/Layout";
import { Badge, Card, Chip, PageHeader, Skeleton } from "@/components/ui/surface";
import { SpecBar } from "@/features/market/bits";
import type { CatalogString } from "@/features/market/types";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { GUIDES, guideBySlug, guideFaq, rankForGuide, type GuideKey } from "@shared/string-guides";
import { stringPath } from "@shared/seo-paths";
import NotFound from "@/pages/not-found";
import { cn } from "@/lib/utils";

const RATINGS: Array<[GuideKey, string]> = [
  ["comfort", "Comfort"],
  ["spin", "Spin"],
  ["control", "Control"],
  ["power", "Power"],
  ["durability", "Durability"],
];

/**
 * /strings: every string in the catalogue, by type, with the "best for" guides.
 * /strings/best/:topic: one guide, ranked by 10IS ratings (never by brand or commission).
 * The server sends the same lists and FAQ as structured data (server/seo/pages.ts).
 */
export default function StringsGuide() {
  const { topic } = useParams<{ topic?: string }>();
  const guide = topic ? guideBySlug(topic) : null;
  const q = useQuery<CatalogString[]>({ queryKey: ["/api/strings"], staleTime: 10 * 60_000 });
  const all = q.data ?? [];
  useDocumentTitle(guide ? `${guide.title} | 10IS` : null);

  if (topic && !guide) return <NotFound />;

  return (
    <Page>
      {guide ? (
        <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
          <Link href="/strings" className="hover:text-ink">
            Strings
          </Link>{" "}
          / <span className="text-ink">{guide.h1}</span>
        </nav>
      ) : null}
      <PageHeader
        eyebrow={guide ? "String guide" : "Strings"}
        title={guide ? guide.h1 : <>Tennis strings, <em className="text-brand">compared</em></>}
        description={
          guide
            ? guide.intro
            : `${all.length || "60+"} strings rated by 10IS for comfort, spin, control, power and durability. Brands can't pay to be listed or to move up.`
        }
      />

      <p className="eyebrow mb-2">Best strings for</p>
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="String guides">
        {GUIDES.map((g) => (
          <Link
            key={g.slug}
            href={`/strings/best/${g.slug}`}
            aria-current={guide?.slug === g.slug ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-2.5 text-sm font-medium transition-all duration-200 ease-spring active:scale-[0.97]",
              guide?.slug === g.slug ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink hover:border-ink/30",
            )}
          >
            {g.key === "comfort" ? "A sore arm" : RATINGS.find(([k]) => k === g.key)![1]}
          </Link>
        ))}
      </nav>

      {q.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      ) : guide ? (
        <GuideList guide={guide} all={all} />
      ) : (
        <ByFamily all={all} />
      )}

      <div className="mt-12 grid gap-3 sm:grid-cols-2">
        <ToolCard href="/tools/string-tension" title="What tension should I use?" body="Free calculator: mains and crosses for your racket and game." />
        <ToolCard href="/setup" title="Not sure which string?" body="Get a free setup for your racket, swing and arm in 60 seconds." />
      </div>
    </Page>
  );
}

function GuideList({ guide, all }: { guide: NonNullable<ReturnType<typeof guideBySlug>>; all: CatalogString[] }) {
  const top = rankForGuide(all, guide.key);
  const qa = guideFaq(guide, top);
  const label = RATINGS.find(([k]) => k === guide.key)![1];
  return (
    <>
      <p className="mb-5 rounded-2xl bg-surface-2/70 px-4 py-3 text-sm leading-relaxed text-muted">{guide.tip}</p>
      <ol className="grid gap-3 md:grid-cols-2">
        {top.map((s, i) => (
          <li key={s.id} className="min-w-0">
            <Link href={stringPath(s)} className="group block h-full">
              <Card className="flex h-full items-start gap-4 p-5 transition-all duration-300 ease-spring group-hover:shadow-lift">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink font-mono text-sm font-semibold text-bg tabular">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="eyebrow">{s.brandName}</p>
                  <h2 className="mt-0.5 font-semibold leading-snug">{s.model}</h2>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge className="capitalize">{s.family}</Badge>
                  </div>
                  <div className="mt-3">
                    <SpecBar label={label} value={s[guide.key] ?? 0} />
                  </div>
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ol>
      <section aria-labelledby="guide-faq" className="mt-12 max-w-3xl">
        <h2 id="guide-faq" className="display text-3xl sm:text-4xl">
          Questions
        </h2>
        <dl className="mt-5 space-y-5">
          {qa.map((x) => (
            <div key={x.q}>
              <dt className="font-semibold">{x.q}</dt>
              <dd className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{x.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}

function ByFamily({ all }: { all: CatalogString[] }) {
  const families = React.useMemo(() => [...new Set(all.map((s) => s.family))], [all]);
  const [family, setFamily] = React.useState<string | null>(null);
  const shown = family ? all.filter((s) => s.family === family) : all;
  return (
    <>
      <p className="eyebrow mb-2">Type</p>
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="String type">
        <Chip selected={!family} onClick={() => setFamily(null)}>
          All types
        </Chip>
        {families.map((f) => (
          <Chip key={f} selected={family === f} onClick={() => setFamily(f)} className="capitalize">
            {f}
          </Chip>
        ))}
      </div>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => (
          <li key={s.id} className="min-w-0">
            <Link href={stringPath(s)} className="group block h-full">
              <Card className="h-full p-5 transition-all duration-300 ease-spring group-hover:shadow-lift">
                <p className="eyebrow">{s.brandName}</p>
                <h2 className="mt-0.5 font-semibold leading-snug">{s.model}</h2>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <Badge className="capitalize">{s.family}</Badge>
                  {s.gauges && <Badge>{s.gauges}</Badge>}
                </div>
                <div className="mt-3 space-y-1.5">
                  {RATINGS.filter(([k]) => s[k] != null)
                    .slice(0, 3)
                    .map(([k, label]) => (
                      <SpecBar key={k} label={label} value={s[k] ?? 0} />
                    ))}
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function ToolCard({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link href={href} className="group block">
      <Card className="flex h-full items-center gap-4 p-4 transition-all duration-300 ease-spring group-hover:shadow-lift">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          <p className="text-sm text-muted">{body}</p>
        </div>
        <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Card>
    </Link>
  );
}
