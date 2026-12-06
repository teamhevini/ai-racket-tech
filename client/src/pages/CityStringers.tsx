import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, MapPin, Search } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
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
  const c = q.data;
  const country = c?.country ?? "US";
  const us = isUS(country);
  const unit = distanceUnitFor(country);
  const label = c ? (us ? `${c.city}, ${c.state}` : `${c.city}, ${countryName(country)}`) : "";
  const finder = c ? `/stringers?near=${encodeURIComponent(us ? label : c.city)}${us ? "" : `&country=${country}`}` : "/stringers";
  useDocumentTitle(c ? `Tennis racket stringing in ${label}: book a stringer | 10IS` : null);

  if (q.isError) return <NotFound />;
  if (!c) {
    return (
      <Page>
        <Skeleton className="h-40 rounded-3xl" />
      </Page>
    );
  }

  const qa = cityFaq(c.city, c.facts);

  return (
    <Page>
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted">
        <Link href="/stringers" className="hover:text-ink">
          Stringers
        </Link>{" "}
        / <span className="text-ink">{label}</span>
      </nav>
      <header className="mb-6 sm:mb-8">
        <p className="eyebrow mb-2">{us ? c.stateName : countryName(country)}</p>
        <h1 className="display text-[2.5rem] leading-[1] sm:text-6xl">
          Racket stringing in <em className="text-brand">{c.city}</em>
        </h1>
        <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-muted">
          {c.shops.length
            ? `${c.shops.length} shop${c.shops.length === 1 ? "" : "s"} on 10IS within ${radiusLabel(c.radiusMiles, unit).replace(/ mi$/, " miles")} of ${label}, nearest first. Book online and watch it go from queue to ready.`
            : `No shops on 10IS near ${label} yet. See every stringer nearby, or open your own shop.`}
        </p>
      </header>

      <Link href={finder} className="group mb-6 block">
        <div className="flex items-center gap-4 rounded-2xl bg-ink px-5 py-4 text-bg transition-transform duration-300 ease-spring group-active:scale-[0.99]">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ball text-ball-ink">
            <Search className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Every stringer near {c.city}</p>
            <p className="text-sm text-bg/65">Including the ones not on 10IS yet.</p>
          </div>
          <ArrowRight className="size-5 shrink-0" />
        </div>
      </Link>

      {c.shops.length > 0 ? (
        <>
          <p className="mb-3 text-sm text-muted">
            Nearest first; shops can't pay to rank higher.{" "}
            <Link href="/how-we-rank" className="underline underline-offset-2">
              How we rank
            </Link>
          </p>
          <ul className="grid gap-3 md:grid-cols-2">
            {c.shops.map((x) => (
              <li key={x.shop.id} className="min-w-0">
                <ShopResultCard result={{ kind: "shop", key: `shop:${x.shop.id}`, distanceMiles: x.distanceMiles, saved: false, shop: x.shop }} carry="" unit={unit} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <EmptyState
          icon={<MapPin />}
          title={`No 10IS shops near ${c.city} yet`}
          body="Search every stringer nearby, invite yours, or open a shop yourself."
          action={
            <Button asChild variant="ink">
              <Link href={finder}>Find stringers near {c.city}</Link>
            </Button>
          }
        />
      )}

      <section aria-labelledby="city-faq" className="mt-12 max-w-3xl">
        <h2 id="city-faq" className="display text-3xl sm:text-4xl">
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

      {c.nearby.length > 0 && (
        <section className="mt-12">
          <h2 className="eyebrow mb-3">Nearby cities</h2>
          <div className="flex flex-wrap gap-2">
            {c.nearby.map((n) => (
              <Link key={n.path} href={n.path} className="rounded-full bg-surface px-4 py-2 text-sm font-medium shadow-card ring-1 ring-line hover:ring-ink/20">
                {n.city}
                {n.state ? `, ${n.state}` : ""}
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="mt-12 grid gap-3 sm:grid-cols-2">
        <OpenYourShopCard title={`String rackets in ${c.city}? Open your shop`} />
        <Link href="/setup" className="group block">
          <Card className="flex h-full items-center gap-4 p-4 transition-all duration-300 ease-spring group-hover:shadow-lift">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Not sure what to ask for?</p>
              <p className="text-sm text-muted">Get a free string and tension setup for your racket first.</p>
            </div>
            <ArrowRight className="size-5 shrink-0 text-muted" />
          </Card>
        </Link>
      </div>
    </Page>
  );
}
