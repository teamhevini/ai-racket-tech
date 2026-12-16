import * as React from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, MapPin, Search, Store, Wrench } from "lucide-react";
import { Page } from "@/components/Layout";
import { ClearInput } from "@/components/ui/field";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { useDebounce } from "@/hooks/use-debounce";
import { DemoNote, Facts, GoCard, RatingInline, RunBy10is, VerifiedShop } from "@/features/market/bits";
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
        title={<Trans t={t} i18nKey="shops.title" components={{ em: <em /> }} />}
        description={carrying ? t("shops.subCarry") : t("shops.sub")}
      />

      {mine.length > 0 && (
        <GoCard
          href="/bookings"
          className="mb-6"
          label={t("shops.yourRestrings")}
          title={active.length ? t("shops.inProgress", { count: active.length, shop: active[0].shop.name }) : t("shops.pastBookings", { count: mine.length })}
        />
      )}

      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-4 top-1/2 z-10 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <ClearInput className="bg-surface pl-11" onClear={() => setQ("")} placeholder={t("shops.searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("shops.searchLabel")} type="search" />
      </div>
      <p className="mb-6 px-1 text-[0.8125rem] text-muted">
        {t("shops.listed")}{" "}
        <Link href="/how-we-rank" className="inline-block py-1 underline underline-offset-2">
          {t("common.howWeRank")}
        </Link>
      </p>

      {shops.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44 rounded-3xl" />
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
        <ul className="reveal grid grid-cols-1 gap-3 md:grid-cols-2">
          {shops.data!.map((s) => (
            <li key={s.id} className="min-w-0">
              <ShopCard shop={s} href={`/shops/${s.slug}${carry}`} />
            </li>
          ))}
        </ul>
      )}

      <GoCard href={`/stringers${carry}`} className="mt-10" icon={<MapPin />} title={t("shops.nearTitle")} body={t("shops.nearBody")} />

      <p className="mt-8 text-center text-sm text-muted">
        {t("shops.stringForLiving")}{" "}
        <Link href="/shop/new" className="inline-block py-3 font-medium text-ink underline underline-offset-4">
          {t("shops.openShop")}
        </Link>
      </p>
    </Page>
  );
}

function ShopCard({ shop, href }: { shop: MarketShop; href: string }) {
  const { t } = useTranslation("market");
  return (
    <Link href={href} className="lift block h-full rounded-3xl">
      <Card className="flex h-full flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="display text-[1.375rem] leading-tight">{shop.name}</h2>
            <p className="mt-0.5 truncate text-[0.9375rem] text-muted">{[shop.city, shop.tagline].filter(Boolean).join(" · ") || t("shops.stringingShop")}</p>
          </div>
          <RatingInline rating={shop.rating} className="shrink-0" />
        </div>
        <Facts className="mt-0.5">
          {shop.pro && <VerifiedShop />}
          {shop.acceptingBookings ? <span>{t("common.taking")}</span> : <span className="font-medium text-ink">{t("common.notTaking")}</span>}
          {shop.isDemo && <DemoNote />}
          {shop.affiliatedWith10is && <RunBy10is />}
        </Facts>
        <dl className="mt-3 grid grid-cols-[auto_1fr_auto] gap-x-5 border-t border-line pt-3.5 text-[0.9375rem] [&_dt]:flex [&_dt]:items-center [&_dt]:gap-1 [&_dt]:text-xs [&_dt]:text-muted">
          <div>
            <dt>
              <Wrench className="size-3" /> {t("shops.from")}
            </dt>
            <dd className="mt-0.5 font-semibold tabular">{cents(shop.labourCents, shop.currency)}</dd>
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
            <dd className="mt-0.5 font-semibold tabular">{shop.rating?.jobs ?? 0}</dd>
          </div>
        </dl>
      </Card>
    </Link>
  );
}
