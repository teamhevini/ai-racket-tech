import * as React from "react";
import { InstallApp } from "@/components/InstallApp";
import { useQuery } from "@tanstack/react-query";
import { Link, Redirect, useParams } from "wouter";
import { CirclePause, Store } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { OpenArrow } from "@/components/motion";
import { Badge, EmptyState, Skeleton } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";
import { Billing } from "@/features/shop/Billing";
import { Customers } from "@/features/shop/Customers";
import { Insights } from "@/features/shop/Insights";
import { Queue } from "@/features/shop/Queue";
import { Settings } from "@/features/shop/Settings";
import type { ShopMe } from "@/features/shop/types";
import { useTranslation } from "react-i18next";

/** Labels and titles live in console.json under tabs.<key>.label / tabs.<key>.title. */
const TABS = [
  { key: "queue", href: "/shop" },
  { key: "customers", href: "/shop/customers" },
  { key: "insights", href: "/shop/insights" },
  { key: "settings", href: "/shop/settings" },
  { key: "billing", href: "/shop/billing" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export default function ShopConsole() {
  const params = useParams<{ tab?: string }>();
  const tabKey = (params.tab ?? "queue") as TabKey;
  const tab = TABS.find((t) => t.key === tabKey);
  const { me, signedIn, loading } = useMe();
  const { t } = useTranslation("console");
  const q = useQuery<ShopMe>({ queryKey: ["/api/shop/me"], enabled: signedIn && !!me.shop });

  if (!loading && !signedIn) return <Redirect to={`/login?next=${encodeURIComponent(window.location.pathname)}`} />;
  if (!tab || params.tab === "queue") return <Redirect to="/shop" />;

  if (loading || (me.shop && q.isLoading)) {
    return (
      <Page>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="mt-3 h-10 w-52" />
        <Skeleton className="mt-6 h-11 w-full max-w-md rounded-full" />
        <Skeleton className="mt-8 h-14 w-full max-w-lg" />
        <Skeleton className="mt-8 h-72 rounded-3xl" />
      </Page>
    );
  }

  const shop = q.data?.shop;
  if (!me.shop || (q.isSuccess && !shop)) {
    return (
      <Page narrow>
        <EmptyState
          className="mt-6"
          icon={<Store />}
          title={t("console.emptyTitle")}
          body={t("console.emptyBody")}
          action={
            <Button asChild size="lg">
              <Link href="/shop/new">{t("console.open")}</Link>
            </Button>
          }
        />
      </Page>
    );
  }

  if (q.isError || !shop || !q.data) {
    return (
      <Page>
        <EmptyState title={t("console.loadError")} body={(q.error as Error | null)?.message ?? t("common.pleaseRetry")} action={<Button onClick={() => q.refetch()}>{t("common.tryAgain")}</Button>} />
      </Page>
    );
  }

  const pro = shop.plan === "pro";
  const counts = q.data.counts;

  return (
    <Page>
      <header className="mb-4 sm:mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[0.9375rem] text-muted">{shop.name}</p>
          {pro ? <Badge tone="ball">Shop Pro</Badge> : <Badge>Shop</Badge>}
        </div>
        <h1 className="display mt-1 text-[2.125rem] leading-[1.1] sm:text-5xl">{t(`tabs.${tab.key}.title`)}</h1>
        {!shop.acceptingBookings && (
          <Link href="/shop/settings" className="mt-1 inline-flex min-h-11 items-center gap-2 text-[0.9375rem] font-medium">
            <CirclePause className="size-5" strokeWidth={1.75} aria-hidden /> {t("console.paused")} <OpenArrow />
          </Link>
        )}
      </header>

      <Tabs current={tabKey} label={t("console.sections")} requested={counts?.requested ?? 0} />

      {tab.key === "queue" && <InstallApp dismissible className="mb-6" />}

      {/* No transform on the queue wrapper: it would trap the fixed walk-in button. */}
      <div key={tabKey} className={tabKey === "queue" ? "pb-20 md:pb-0" : "reveal"}>
        {tabKey === "queue" && <Queue />}
        {tabKey === "customers" && <Customers />}
        {tabKey === "insights" && <Insights />}
        {tabKey === "settings" && <Settings key={shop.id} shop={shop} />}
        {tabKey === "billing" && <Billing data={q.data} />}
        {tabKey === "queue" && q.data.growth && <Growth {...q.data.growth} />}
      </div>
    </Page>
  );
}

/** One row of tabs. On a phone it scrolls sideways and keeps the open tab in view. */
function Tabs({ current, label, requested }: { current: TabKey; label: string; requested: number }) {
  const { t } = useTranslation("console");
  const row = React.useRef<HTMLUListElement>(null);
  React.useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [current]);
  return (
    <nav aria-label={label} className="-mx-4 mb-6 sm:mx-0 sm:mb-8">
      <ul ref={row} className="no-scrollbar relative flex gap-1 overflow-x-auto px-4 sm:-mx-4">
        {TABS.map((tb) => {
          const active = tb.key === current;
          return (
            <li key={tb.key} className="shrink-0">
              <Link
                href={tb.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[0.9375rem] font-medium transition-colors duration-200 active:scale-[0.97]",
                  active ? "bg-ink text-bg" : "text-muted hover:text-ink",
                )}
              >
                {t(`tabs.${tb.key}.label`)}
                {tb.key === "queue" && requested > 0 && <span className={cn("tabular", active ? "text-bg/70" : "text-ink")}>{requested}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** What 10IS is bringing back to this shop: the answer to "why would I use this?" */
function Growth({ linkedCustomers, remindersThisMonth, notLinked }: NonNullable<ShopMe["growth"]>) {
  const { t } = useTranslation("console");
  if (!linkedCustomers && !remindersThisMonth && !notLinked) return null;
  const items: Array<[number, string]> = [
    [remindersThisMonth, t("growth.reminders", { count: remindersThisMonth })],
    [linkedCustomers, t("growth.linked", { count: linkedCustomers })],
  ];
  return (
    <section aria-label={t("growth.aria")} className="mt-14">
      <h2 className="display text-[1.375rem] leading-tight">{t("growth.title")}</h2>
      <dl className="mt-3 divide-y divide-line rounded-3xl bg-surface px-4 sm:px-5">
        {items.map(([n, label]) => (
          <div key={label} className="flex min-h-14 items-center gap-4 py-2">
            <dt className="order-2 text-[0.9375rem] leading-snug text-muted">{label}</dt>
            <dd className="min-w-8 text-2xl font-bold tabular">{n}</dd>
          </div>
        ))}
      </dl>
      {notLinked > 0 && <p className="mt-3 text-sm leading-relaxed text-muted">{t("growth.notLinked", { count: notLinked })}</p>}
    </section>
  );
}
