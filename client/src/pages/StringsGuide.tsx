import * as React from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/Layout";
import { Rows } from "@/components/ui/rows";
import { Card, Chip, PageHeader, Skeleton } from "@/components/ui/surface";
import type { CatalogString } from "@/features/market/types";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { GUIDES, guideBySlug, guideFaq, rankForGuide, type GuideKey } from "@shared/string-guides";
import { stringPath } from "@shared/seo-paths";
import NotFound from "@/pages/not-found";
import { Faq, LinkRow } from "@/pages/Tools";
import { cn } from "@/lib/utils";

const RATINGS: Array<[GuideKey, string]> = [
  ["comfort", "Comfort"],
  ["spin", "Spin"],
  ["control", "Control"],
  ["power", "Power"],
  ["durability", "Durability"],
];

/** One line of chips that scrolls sideways on a phone and wraps on a wide screen. */
const CHIP_ROW = "no-scrollbar -mx-4 mb-6 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0";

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
        title={guide ? guide.h1 : <>Tennis strings, <em>compared</em></>}
        description={
          guide
            ? guide.intro
            : `${all.length || "60+"} strings rated by 10IS for comfort, spin, control, power and durability. Brands can't pay to be listed or to move up.`
        }
      />

      <p className="eyebrow mb-2">Best strings for</p>
      <nav className={CHIP_ROW} aria-label="String guides">
        {GUIDES.map((g) => (
          <Link
            key={g.slug}
            href={`/strings/best/${g.slug}`}
            aria-current={guide?.slug === g.slug ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-[0.9375rem] font-medium transition-all duration-200 ease-spring active:scale-[0.97]",
              guide?.slug === g.slug ? "bg-ink text-bg" : "bg-surface text-ink hover:bg-surface-2",
            )}
          >
            {g.key === "comfort" ? "A sore arm" : RATINGS.find(([k]) => k === g.key)![1]}
          </Link>
        ))}
      </nav>

      {q.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 rounded-3xl" />
          ))}
        </div>
      ) : guide ? (
        <GuideList guide={guide} all={all} />
      ) : (
        <ByFamily all={all} />
      )}

      <Rows className="mt-12 max-w-3xl">
        <LinkRow href="/tools/string-tension" title="What tension should I use?" note="Free calculator: mains and crosses for your racket and game." />
        <LinkRow href="/setup" title="Not sure which string?" note="Answer quick questions for about a minute and get a free setup for your racket, swing and arm." />
      </Rows>
    </Page>
  );
}

function GuideList({ guide, all }: { guide: NonNullable<ReturnType<typeof guideBySlug>>; all: CatalogString[] }) {
  const top = rankForGuide(all, guide.key);
  const qa = guideFaq(guide, top);
  const label = RATINGS.find(([k]) => k === guide.key)![1];
  return (
    <>
      <p className="mb-6 max-w-2xl  text-[1.0625rem] font-medium leading-snug">{guide.tip}</p>
      <div className="grid items-start gap-12 lg:grid-cols-[1.35fr_1fr] lg:gap-8">
        <ol className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
          {top.map((s, i) => (
            <li key={s.id}>
              <Link href={stringPath(s)} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-surface-2/60 sm:px-5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink text-[0.9375rem] font-bold text-bg tabular">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[1.0625rem] font-semibold leading-snug">{s.model}</h2>
                  <p className="text-[0.9375rem] leading-snug text-muted">
                    {s.brandName} · <span className="capitalize">{s.family}</span>
                  </p>
                </div>
                <Score label={label} value={s[guide.key] ?? 0} className="w-[6rem]" />
              </Link>
            </li>
          ))}
        </ol>
        <Faq id="guide-faq" items={qa} className="mt-0" />
      </div>
    </>
  );
}

/** A rating out of ten: the number, with a thin line under it to compare by eye. */
function Score({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className={cn("shrink-0", className)}>
      <p className="flex items-baseline justify-between gap-1">
        <span className="text-xs text-muted">{label}</span>
        <span className="text-[1.0625rem] font-semibold leading-none tabular">
          {value}
          <span className="text-xs font-normal text-muted">/10</span>
        </span>
      </p>
      <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={1} aria-valuemax={10} aria-valuenow={value} aria-label={label}>
        <div className="h-full rounded-full bg-ink" style={{ width: `${value * 10}%` }} />
      </div>
    </div>
  );
}

function ByFamily({ all }: { all: CatalogString[] }) {
  const families = React.useMemo(() => [...new Set(all.map((s) => s.family))], [all]);
  const [family, setFamily] = React.useState<string | null>(null);
  const shown = family ? all.filter((s) => s.family === family) : all;
  return (
    <>
      <p className="eyebrow mb-2">Type</p>
      <div className={CHIP_ROW} role="group" aria-label="String type">
        <Chip selected={!family} className="shrink-0" onClick={() => setFamily(null)}>
          All types
        </Chip>
        {families.map((f) => (
          <Chip key={f} selected={family === f} onClick={() => setFamily(f)} className="shrink-0 capitalize">
            {f}
          </Chip>
        ))}
      </div>
      <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((s) => (
          <li key={s.id} className="min-w-0">
            <Link href={stringPath(s)} className="lift block h-full rounded-3xl">
              <Card className="flex h-full flex-col p-5">
                <h2 className="text-[1.0625rem] font-semibold leading-snug">{s.model}</h2>
                <p className="mt-0.5 text-[0.9375rem] leading-snug text-muted">
                  {s.brandName} · <span className="capitalize">{s.family}</span>
                  {s.gauges && <> · {s.gauges}</>}
                </p>
                <div className="mt-auto grid grid-cols-3 gap-4 pt-5">
                  {RATINGS.filter(([k]) => s[k] != null)
                    .slice(0, 3)
                    .map(([k, label]) => (
                      <Score key={k} label={label} value={s[k] ?? 0} />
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
