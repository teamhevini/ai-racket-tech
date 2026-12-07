import { InstallApp } from "@/components/InstallApp";
import { useQuery } from "@tanstack/react-query";
import { Link, Redirect, useParams } from "wouter";
import { BellRing, Store } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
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
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-3 h-12 w-64" />
        <div className="mt-8 grid grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="mt-6 h-72 rounded-2xl" />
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
      <header className="mb-5 sm:mb-7">
        <div className="flex flex-wrap items-center gap-2">
          <p className="eyebrow">{shop.name}</p>
          {pro ? <Badge tone="ball">Shop Pro</Badge> : <Badge>Shop</Badge>}
          {!shop.acceptingBookings && (
            <Link href="/shop/settings">
              <Badge tone="clay">{t("console.paused")}</Badge>
            </Link>
          )}
        </div>
        <h1 className="display mt-2 text-[2.5rem] leading-[1.02] sm:text-5xl">{t(`tabs.${tab.key}.title`)}</h1>
      </header>

      {tab.key === "queue" && <InstallApp dismissible className="mb-5" />}

      <nav aria-label={t("console.sections")} className="mb-6">
        <ul className="flex flex-wrap gap-2">
          {TABS.map((tb) => {
            const active = tb.key === tabKey;
            const badge = tb.key === "queue" && counts?.requested ? counts.requested : null;
            return (
              <li key={tb.key}>
                <Link
                  href={tb.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-all duration-200 ease-spring active:scale-[0.97]",
                    active ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink hover:border-ink/30",
                  )}
                >
                  {t(`tabs.${tb.key}.label`)}
                  {badge != null && (
                    <span className="grid min-w-5 place-items-center rounded-full bg-brand px-1.5 text-2xs font-bold leading-5 text-brand-ink">{badge}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {tab.key === "queue" && q.data.growth && <Growth {...q.data.growth} />}

      {/* No transform on the queue wrapper: it would trap the fixed walk-in button. */}
      <div key={tabKey} className={tabKey === "queue" ? undefined : "animate-fade-up"}>
        {tabKey === "queue" && <Queue />}
        {tabKey === "customers" && <Customers />}
        {tabKey === "insights" && <Insights />}
        {tabKey === "settings" && <Settings key={shop.id} shop={shop} />}
        {tabKey === "billing" && <Billing data={q.data} />}
      </div>
    </Page>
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
    <section aria-label={t("growth.aria")} className="mb-5 rounded-2xl bg-grass/10 p-4 ring-1 ring-grass/25">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <BellRing className="size-4 text-grass" /> {t("growth.title")}
      </p>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
        {items.map(([n, label]) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <dt className="sr-only">{label}</dt>
            <dd className="font-mono text-2xl font-bold tabular">{n}</dd>
            <span className="text-sm text-muted">{label}</span>
          </div>
        ))}
      </dl>
      {notLinked > 0 && (
        <p className="mt-2 text-sm text-muted">
          {t("growth.notLinked", { count: notLinked })}
        </p>
      )}
    </section>
  );
}
