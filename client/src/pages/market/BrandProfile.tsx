import { Link, useParams } from "wouter";
import { normaliseWebsite } from "@shared/urls";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Gift, Globe, Info } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { OpenArrow } from "@/components/motion";
import { Rows } from "@/components/ui/rows";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { DemoBadge } from "@/features/market/bits";
import { cents, type BrandResponse } from "@/features/market/types";
import { useTranslation } from "react-i18next";

export default function BrandProfile() {
  const { slug } = useParams<{ slug: string }>();
  const { t } = useTranslation("market");
  const q = useQuery<BrandResponse>({ queryKey: [`/api/brands/${slug}`] });

  if (q.isLoading) {
    return (
      <Page>
        <Skeleton className="h-64 rounded-3xl" />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 rounded-3xl" />
          ))}
        </div>
      </Page>
    );
  }
  if (q.isError || !q.data) {
    return (
      <Page narrow>
        <EmptyState title={t("brand.notFound")} body={t("brand.notFoundBody")} />
      </Page>
    );
  }

  const b = q.data;
  const accent = b.accent ?? "rgb(var(--ink))";

  return (
    <Page className="pb-16">
      <header>
        {/* The brand's own color, once. */}
        <span aria-hidden className="mb-5 block h-1.5 w-12 rounded-full" style={{ backgroundColor: accent }} />
        <p className="text-[1.0625rem] text-muted">{t(`brand.kind.${b.kind}`)}</p>
        <h1 className="display text-[2.75rem] leading-[1.02] tracking-[-0.035em] sm:text-6xl">{b.name}</h1>
        {b.tagline && <p className="mt-3 max-w-2xl text-[1.1875rem] leading-snug text-muted">{b.tagline}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.9375rem]">
          {b.verified ? (
            <span className="inline-flex items-center gap-1.5">
              <BadgeCheck className="size-[1.125rem] text-grass" aria-hidden /> {t("common.verifiedBrand")}
            </span>
          ) : (
            <span className="inline-flex items-start gap-1.5 text-muted">
              <Info className="mt-0.5 size-[1.125rem] shrink-0" aria-hidden /> {t("brand.unmanaged", { name: b.name })}
            </span>
          )}
          {b.isDemo && <DemoBadge />}
        </div>
        {b.website && (
          <Button asChild variant="secondary" className="mt-5">
            <a href={normaliseWebsite(b.website) ?? undefined} target="_blank" rel="noopener noreferrer">
              <Globe /> {t("common.website")}
            </a>
          </Button>
        )}
      </header>

      {b.about && (
        <section className="mt-8 max-w-2xl ">
          <p className="whitespace-pre-line text-[1.0625rem] leading-relaxed text-muted">{b.about}</p>
        </section>
      )}

      {b.programs.length > 0 && (
        <section className="mt-12" aria-labelledby="programs">
          <h2 id="programs" className="display mb-4  text-[1.375rem] leading-tight sm:text-3xl">
            {t("brand.freeSamples")}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {b.programs.map((p) => (
              <Link key={p.id} href={`/strings/${p.stringId}`} className="lift block rounded-3xl">
                <Card className="flex h-full flex-col p-5">
                  <p className="flex items-center gap-2 text-[0.9375rem] text-muted">
                    <Gift className="size-[1.125rem]" strokeWidth={1.75} aria-hidden /> {t("common.brandFundedSample")}
                  </p>
                  <p className="display mt-2 text-[1.375rem] leading-tight">{p.title}</p>
                  {p.pitch && <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{p.pitch}</p>}
                  <p className="mt-auto flex items-center gap-1 pt-4 text-[0.9375rem] font-medium">
                    {t("brand.findStringer")} <OpenArrow />
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mt-12" aria-labelledby="strings">
        <h2 id="strings" className="display mb-4  text-[1.375rem] leading-tight sm:text-3xl">
          {b.kind === "retailer" ? t("brand.strings") : t("brand.stringsBy", { name: b.name })}
        </h2>
        {b.strings.length === 0 ? (
          <p className="text-[1.0625rem] text-muted">{t("brand.noStrings")}</p>
        ) : (
          <Rows>
            {b.strings.map((s) => (
              <li key={s.id}>
                <Link href={`/strings/${s.id}`} className="flex items-center gap-4 px-4 py-4 transition-colors hover:bg-surface-2/60 sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[1.0625rem] font-semibold leading-snug">{s.model}</span>
                    <span className="block text-[0.9375rem] leading-snug text-muted">
                      <span className="capitalize">{s.family}</span>
                      {s.gauges ? ` · ${s.gauges}` : ""}
                    </span>
                    {s.description && <span className="mt-1 line-clamp-2 text-[0.9375rem] leading-snug text-muted">{s.description}</span>}
                  </span>
                  <span className="shrink-0 text-[1.0625rem] font-semibold tabular">{s.setPriceCents ? cents(s.setPriceCents) : ""}</span>
                  <OpenArrow className="text-muted" />
                </Link>
              </li>
            ))}
          </Rows>
        )}
      </section>
    </Page>
  );
}
