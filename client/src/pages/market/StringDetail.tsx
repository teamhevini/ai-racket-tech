import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BadgeCheck, CalendarCheck, Gift, Star } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/rows";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { SpecBar } from "@/features/market/bits";
import { AffiliateDisclosure, OfferList } from "@/features/market/Offers";
import { bookingQuery, cents, type StringDetailResponse } from "@/features/market/types";
import { LinkRow } from "@/pages/Tools";
import { useTranslation } from "react-i18next";

/** Labels live in market.json under spec.<key>. */
const SPECS = ["comfort", "spin", "control", "power", "durability"] as const;

export default function StringDetail() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation("market");
  const ref = new URLSearchParams(window.location.search).get("ref");
  const q = useQuery<StringDetailResponse>({ queryKey: [`/api/strings/${id}`] });

  if (q.isLoading) {
    return (
      <Page narrow>
        <Skeleton className="mb-6 h-6 w-24" />
        <Skeleton className="h-56 rounded-3xl" />
        <Skeleton className="mt-4 h-48 rounded-3xl" />
      </Page>
    );
  }
  if (q.isError || !q.data) {
    return (
      <Page narrow>
        <EmptyState
          title={t("string.notFound")}
          body={t("string.notFoundBody")}
          action={
            <Button asChild variant="secondary">
              <Link href="/setup">{t("string.getSetup")}</Link>
            </Button>
          }
        />
      </Page>
    );
  }

  const s = q.data;
  const specs = SPECS.filter((k) => s[k] != null);
  const bookHref = `/shops?${bookingQuery({ stringId: s.id, affiliateCode: ref })}`;

  return (
    <Page narrow className="pb-16">
      <Button variant="ghost" size="sm" className="-ml-3 mb-4 hidden md:inline-flex" onClick={() => history.back()}>
        <ArrowLeft /> {t("common.back")}
      </Button>

      <header>
        {s.brand ? (
          <Link href={`/brands/${s.brand.slug}`} className="inline-flex min-h-11 items-center gap-1.5 text-[1.0625rem] text-muted hover:text-ink">
            {s.brand.name}
            {s.brand.verified && <BadgeCheck className="size-[1.125rem] text-grass" aria-label={t("common.verifiedBrand")} />}
          </Link>
        ) : (
          <p className="text-[1.0625rem] text-muted">{s.brandName}</p>
        )}
        <h1 className="display text-[2.75rem] leading-[1.02] tracking-[-0.035em] sm:text-6xl">{s.model}</h1>
        {s.description && <p className="mt-3 text-[1.0625rem] leading-snug text-muted">{s.description}</p>}
        {s.rating && (
          <p className="mt-4 flex items-start gap-2 text-[0.9375rem] leading-snug">
            <Star className="mt-px size-[1.125rem] shrink-0 fill-current" aria-hidden />
            <span>
              <span className="font-semibold tabular">{s.rating.avg.toFixed(1)}</span> <span className="text-muted">{t("string.ratingFrom", { count: s.rating.players })}</span>
            </span>
          </p>
        )}
      </header>

      <Button asChild size="lg" className="mt-6 w-full sm:w-auto">
        <Link href={bookHref}>
          <CalendarCheck /> {t("string.bookStrung")}
        </Link>
      </Button>

      <section className="mt-12" aria-labelledby="specs">
        <h2 id="specs" className="display mb-4  text-[1.375rem] leading-tight sm:text-3xl">
          {t("string.profile")}
        </h2>
        <Card className="px-4 py-5 sm:px-5">
          <dl className="mb-5 grid grid-cols-3 gap-3 border-b border-line pb-5">
            {[
              [t("string.gauges"), s.gauges ?? "—"],
              [t("string.stiffness"), s.stiffness ? `${s.stiffness} lb/in` : "—"],
              [t("string.setPrice"), cents(s.setPriceCents)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="mt-0.5 text-[1.0625rem] font-semibold tabular">{value}</dd>
              </div>
            ))}
          </dl>
          {specs.length ? (
            <div className="space-y-4">
              {specs.map((k) => (
                <SpecBar key={k} label={t(`spec.${k}`)} value={s[k]!} />
              ))}
            </div>
          ) : (
            <p className="text-[0.9375rem] text-muted">{t("string.specsPending")}</p>
          )}
          <p className="mt-5 text-xs leading-snug text-muted">{t("string.specsNote")}</p>
        </Card>
      </section>

      {s.sampleShops.length > 0 && (
        <section className="mt-12" aria-labelledby="samples">
          <h2 id="samples" className="display mb-4  text-[1.375rem] leading-tight sm:text-3xl">
            {t("string.freeSampleAt")}
          </h2>
          <Rows>
            {s.sampleShops.map((p) => (
              <LinkRow
                key={`${p.programId}-${p.shopSlug}`}
                href={`/shops/${p.shopSlug}`}
                icon={<Gift strokeWidth={1.75} />}
                title={p.shopName}
                note={
                  <>
                    {p.title}
                    {p.city ? ` · ${p.city}` : ""} · {t("string.brandFunded")}
                  </>
                }
              />
            ))}
          </Rows>
        </section>
      )}

      <section className="mt-12" aria-labelledby="buy">
        <h2 id="buy" className="display mb-4  text-[1.375rem] leading-tight sm:text-3xl">
          {t("string.buy")}
        </h2>
        <Card className="px-4 py-2 sm:px-5 [&>p]:py-2 [&>p]:text-[0.9375rem]">
          <OfferList offers={s.offers} src="string-page" />
        </Card>
        {s.offers.length > 0 && <AffiliateDisclosure className="mt-3" />}
      </section>
    </Page>
  );
}
