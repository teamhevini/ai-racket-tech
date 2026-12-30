import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Trans, useTranslation } from "react-i18next";
import { MapPin, Search } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/surface";
import { GoCard } from "@/features/market/bits";
import { OpenYourShopCard } from "@/features/market/OpenYourShop";
import { type MarketShop } from "@/features/market/types";
import { cityFaq, type CityFacts } from "@shared/city-faq";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { ShopResultCard } from "@/pages/Stringers";
import NotFound from "@/pages/not-found";
import { countryName, distanceUnitFor, isUS } from "@shared/countries";
import { radiusLabel } from "@/lib/intl";

interface CityResponse {
  city: string;
  state: string;
  stateName: string;
  /** Left out by servers from before 10IS went worldwide: the US. */
  country?: string;
  path: string;
  radiusMiles: number;
  facts: CityFacts;
  nearby: Array<{ city: string; state: string; country?: string; path: string; shops: number; distanceMiles: number }>;
  shops: Array<{ distanceMiles: number; shop: MarketShop }>;
}

/**
 * "Tennis racket stringing in Portland, OR": the 10IS shops near a city, nearest
 * first (never by plan), with the facts players search for. The server sends the
 * same content and FAQ as structured data (server/seo/pages.ts).
 */
export default function CityStringers() {
  // US: /stringers/or/portland. Elsewhere: /gb/stringers/liverpool.
  const { state, city, country: cc } = useParams<{ state?: string; city: string; country?: string }>();
  const api = cc ? `/api/stringers/world/${cc.toLowerCase()}/${city}` : `/api/stringers/city/${state}/${city}`;
  const q = useQuery<CityResponse>({ queryKey: [api], retry: false });
  const { t, i18n } = useTranslation("city");
  const locale = i18n.language || "en";
  const c = q.data;
  const country = c?.country ?? "US";
  const us = isUS(country);
  const unit = distanceUnitFor(country);
  const label = c ? (us ? `${c.city}, ${c.state}` : `${c.city}, ${countryName(country, locale)}`) : "";
  const finder = c ? `/stringers?near=${encodeURIComponent(us ? label : c.city)}${us ? "" : `&country=${country}`}` : "/stringers";
  useDocumentTitle(c ? t("title", { place: label }) : null);

  if (q.isError) return <NotFound />;
  if (!c) {
    return (
      <Page>
        <Skeleton className="h-40 rounded-3xl" />
      </Page>
    );
  }

  const firstBookable = c.shops.find((x) => x.shop.acceptingBookings)?.shop.id;

  // English comes straight from shared/city-faq (word-for-word the server's structured data); other languages from city.json.
  const qa = cityFaq(c.city, c.facts, { locale, translate: (id, english, vars) => t(`faq.${id}`, { ...vars, defaultValue: english }) });
  const radius = unit === "km" ? radiusLabel(c.radiusMiles, unit) : t("miles", { count: c.radiusMiles });

  return (
    <Page>
      <nav aria-label="Breadcrumb" className="mb-2 text-[0.9375rem] text-muted">
        <Link href="/stringers" className="inline-block py-2.5 hover:text-ink">
          {t("crumb")}
        </Link>{" "}
        / <span className="text-ink">{label}</span>
      </nav>
      <header className="mb-6 sm:mb-8">
        <p className="eyebrow mb-2">{us ? c.stateName : countryName(country, locale)}</p>
        <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">
          <Trans t={t} i18nKey="heading" values={{ city: c.city }} components={{ em: <em /> }} />
        </h1>
        <p className="mt-2 max-w-xl text-[1.0625rem] leading-snug text-muted">
          {c.shops.length ? t("intro", { count: c.shops.length, radius, place: label }) : t("introNone", { place: label })}
        </p>
      </header>

      <GoCard href={finder} className="mb-6" icon={<Search />} title={t("every", { city: c.city })} body={t("everySub")} />

      {c.shops.length > 0 ? (
        <>
          <p className="mb-3 text-[0.9375rem] text-muted">
            {t("rankNote")}{" "}
            <Link href="/how-we-rank" className="inline-block py-1 underline underline-offset-2">
              {t("rankLink")}
            </Link>
          </p>
          <ul className="grid gap-3 md:grid-cols-2">
            {c.shops.map((x) => (
              <li key={x.shop.id} className="min-w-0">
                <ShopResultCard result={{ kind: "shop", key: `shop:${x.shop.id}`, distanceMiles: x.distanceMiles, saved: false, shop: x.shop }} carry="" unit={unit} primary={x.shop.id === firstBookable} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          icon={<MapPin />}
          title={t("emptyTitle", { city: c.city })}
          body={t("emptyBody")}
          action={
            <Button asChild>
              <Link href={finder}>{t("emptyAction", { city: c.city })}</Link>
            </Button>
          }
        />
      )}

      <section aria-labelledby="city-faq" className="mt-12 max-w-3xl">
        <h2 id="city-faq" className="display text-[1.375rem] leading-tight">
          {t("questions")}
        </h2>
        <dl className="mt-5 space-y-5">
          {qa.map((x) => (
            <div key={x.q}>
              <dt className="text-[1.0625rem] font-semibold leading-snug">{x.q}</dt>
              <dd className="mt-1 text-[0.9375rem] leading-normal text-muted">{x.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      {c.nearby.length > 0 && (
        <section className="mt-12">
          <h2 className="display mb-4 text-[1.375rem] leading-tight">{t("nearby")}</h2>
          <div className="flex flex-wrap gap-2">
            {c.nearby.map((n) => (
              <Link key={n.path} href={n.path} className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-[0.9375rem] font-medium transition-colors hover:bg-surface-2">
                {n.city}
                {n.state ? `, ${n.state}` : ""}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="mt-12 grid gap-3 sm:grid-cols-2">
        <OpenYourShopCard title={t("openShop", { city: c.city })} />
        <GoCard href="/setup" title={t("setupTitle")} body={t("setupBody")} />
      </div>
    </Page>
  );
}
