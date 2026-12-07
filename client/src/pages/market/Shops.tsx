import * as React from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Clock, MapPin, Search, Store, Wrench } from "lucide-react";
import { Page } from "@/components/Layout";
import { Input } from "@/components/ui/field";
import { Badge, Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { useDebounce } from "@/hooks/use-debounce";
import { DemoBadge, RatingInline, RunBy10isBadge, VerifiedShopBadge } from "@/features/market/bits";
import { ACTIVE_STATUSES, cents, prefillFromSearch, bookingQuery, turnaroundLabel, type MarketShop, type PlayerBooking } from "@/features/market/types";
import { Trans, useTranslation } from "react-i18next";

export default function Shops() {
  const { signedIn } = useMe();
  const { t } = useTranslation("market");
  const [q, setQ] = React.useState("");
  const dq = useDebounce(q.trim(), 250);
  const shops = useQuery<MarketShop[]>({ queryKey: [`/api/shops${dq ? `?q=${encodeURIComponent(dq)}` : ""}`] });
  const bookings = useQuery<PlayerBooking[]>({ queryKey: ["/api/bookings"], enabled: signedIn });

  // Carry a pending booking (from a reminder, setup or string page) through to the shop page.
  const carry = React.useMemo(() => {
    const p = prefillFromSearch(window.location.search);
    return p ? `?${bookingQuery(p)}` : "";
  }, []);
  const carrying = carry.length > 0;

  const mine = bookings.data ?? [];
  const active = mine.filter((b) => ACTIVE_STATUSES.includes(b.status));

  return (
    <Page>
      <PageHeader
        eyebrow={t("shops.eyebrow")}
        title={<Trans t={t} i18nKey="shops.title" components={{ em: <em className="text-brand" /> }} />}
        description={carrying ? t("shops.subCarry") : t("shops.sub")}
      />

      {mine.length > 0 && (
        <Link href="/bookings" className="group mb-6 block">
          <div className="flex items-center justify-between gap-4 rounded-2xl bg-ink px-5 py-4 text-bg transition-transform duration-300 ease-spring group-active:scale-[0.99]">
            <div className="min-w-0">
              <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-ball">{t("shops.yourRestrings")}</p>
              <p className="mt-0.5 truncate font-medium">
                {active.length ? t("shops.inProgress", { count: active.length, shop: active[0].shop.name }) : t("shops.pastBookings", { count: mine.length })}
              </p>
            </div>
            <ArrowRight className="size-5 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </div>
        </Link>
      )}

      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input className="pl-11" placeholder={t("shops.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("shops.searchLabel")} type="search" />
      </div>
      <p className="mb-6 text-xs text-muted">
        {t("shops.listed")}{" "}
        <Link href="/how-we-rank" className="underline underline-offset-2">
          {t("common.howWeRank")}
        </Link>
      </p>

      {shops.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44 rounded-2xl" />
          ))}
        </div>
      ) : shops.isError ? (
        <EmptyState title={t("shops.loadError")} body={(shops.error as Error).message} />
      ) : (shops.data ?? []).length === 0 ? (
        <EmptyState
          icon={<Store />}
          title={dq ? t("shops.noMatch", { q: dq }) : t("shops.none")}
          body={t("shops.noneBody")}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {shops.data!.map((s, i) => (
            <li key={s.id} className="min-w-0 animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <ShopCard shop={s} href={`/shops/${s.slug}${carry}`} />
            </li>
          ))}
        </ul>
      )}

      <Link href={`/stringers${carry}`} className="group mt-10 block">
        <Card className="flex items-center gap-4 p-5 transition-all duration-300 ease-spring group-hover:shadow-lift">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
            <MapPin className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{t("shops.nearTitle")}</p>
            <p className="text-sm text-muted">{t("shops.nearBody")}</p>
          </div>
          <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
        </Card>
      </Link>

      <p className="mt-8 text-center text-sm text-muted">
        {t("shops.stringForLiving")}{" "}
        <Link href="/shop/new" className="font-medium text-ink underline underline-offset-4">
          {t("shops.openShop")}
        </Link>
      </p>
    </Page>
  );
}

function ShopCard({ shop, href }: { shop: MarketShop; href: string }) {
  const { t } = useTranslation("market");
  return (
    <Link href={href} className="group block h-full">
      <Card className="flex h-full flex-col p-5 transition-all duration-300 ease-spring group-hover:-translate-y-0.5 group-hover:shadow-lift">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="display text-2xl leading-tight">{shop.name}</h2>
            <p className="mt-0.5 truncate text-sm text-muted">{[shop.city, shop.tagline].filter(Boolean).join(" · ") || t("shops.stringingShop")}</p>
          </div>
          <RatingInline rating={shop.rating} className="shrink-0" />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {shop.pro && <VerifiedShopBadge />}
          {shop.acceptingBookings ? <Badge tone="grass">{t("common.taking")}</Badge> : <Badge>{t("common.notTaking")}</Badge>}
          {shop.isDemo && <DemoBadge />}
          {shop.affiliatedWith10is && <RunBy10isBadge />}
        </div>
        <dl className="mt-auto grid grid-cols-3 gap-3 border-t border-line pt-4 text-sm [&_dt]:flex [&_dt]:items-center [&_dt]:gap-1 [&_dt]:text-xs [&_dt]:text-muted">
          <div>
            <dt>
              <Wrench className="size-3" /> {t("shops.from")}
            </dt>
            <dd className="mt-0.5 font-mono font-semibold tabular">{cents(shop.labourCents, shop.currency)}</dd>
          </div>
          <div>
            <dt>
              <Clock className="size-3" /> {t("common.turnaround")}
            </dt>
            <dd className="mt-0.5 font-semibold">{turnaroundLabel(shop.turnaroundHours)}</dd>
          </div>
          <div>
            <dt>
              <CheckCircle2 className="size-3" /> {t("shops.restrings")}
            </dt>
            <dd className="mt-0.5 font-mono font-semibold tabular">{shop.rating?.jobs ?? 0}</dd>
          </div>
        </dl>
      </Card>
    </Link>
  );
}
