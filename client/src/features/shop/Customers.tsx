import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { BellRing, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClearInput } from "@/components/ui/field";
import { EmptyState, Skeleton } from "@/components/ui/surface";
import { cents } from "@/features/market/types";
import { useTranslation } from "react-i18next";
import { ShopUpgrade } from "./ShopUpgrade";
import type { Customer, ShopMe } from "./types";

/** "3 days ago" in the reader's language; same buckets as relativeDays in lib/format. */
function lastIn(d: string | null | undefined, lng: string): string {
  if (!d) return "—";
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(new Date(d))) / 86_400_000);
  const rtf = new Intl.RelativeTimeFormat(lng, { numeric: "auto" });
  if (days < 7) return rtf.format(-days, "day");
  if (days < 60) return rtf.format(-Math.round(days / 7), "week");
  return rtf.format(-Math.round(days / 30), "month");
}

export function Customers() {
  const q = useQuery<{ pro: boolean; customers: Customer[] }>({ queryKey: ["/api/shop/customers"] });
  const [search, setSearch] = React.useState("");
  const { t } = useTranslation("console");
  const currency = useQuery<ShopMe>({ queryKey: ["/api/shop/me"] }).data?.shop?.currency ?? "USD";

  if (q.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28 rounded-3xl" />
        <Skeleton className="h-96 rounded-3xl" />
      </div>
    );
  }
  if (q.isError) return <EmptyState title={t("customers.loadError")} body={(q.error as Error).message} action={<Button onClick={() => q.refetch()}>{t("common.tryAgain")}</Button>} />;

  const { pro, customers } = q.data!;
  const term = search.trim().toLowerCase();
  const list = term ? customers.filter((c) => [c.name, c.email, c.phone, ...c.rackets].some((x) => x?.toLowerCase().includes(term))) : customers;
  const dueCount = customers.filter((c) => c.due?.length).length;

  return (
    <div className="space-y-6">
      {pro ? (
        <div className="max-w-2xl">
            <h2 className="display text-[1.375rem] leading-tight">
              {dueCount ? t("customers.due", { count: dueCount }) : t("customers.noneDue")}
            </h2>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted">
              {t("customers.dueBody")}
            </p>
        </div>
      ) : (
        <ShopUpgrade
          title={t("customers.upgradeTitle")}
          body={t("customers.upgradeBody")}
        />
      )}

      {customers.length > 0 && (
        <div className="relative max-w-md">
          <ClearInput value={search} onClear={() => setSearch("")} onChange={(e) => setSearch(e.target.value)} placeholder={t("customers.searchPlaceholder")} className="bg-surface pl-11" aria-label={t("customers.searchAria")} />
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        </div>
      )}

      {customers.length === 0 ? (
        <EmptyState icon={<Users />} title={t("customers.emptyTitle")} body={t("customers.emptyBody")} />
      ) : list.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">{t("customers.noMatch", { search })}</p>
      ) : (
        <ul className="reveal grid gap-3 md:grid-cols-2">
          {list.map((c) => (
            <CustomerCard key={c.key} c={c} pro={pro} currency={currency} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Who they are, what they play with, what they've spent; the last line only when their strings are due. */
function CustomerCard({ c, pro, currency }: { c: Customer; pro: boolean; currency: string }) {
  const { t, i18n } = useTranslation("console");
  const due = pro ? c.due ?? [] : [];
  const facts: Array<[string, string]> = [
    [t("customers.jobs"), String(c.jobs)],
    [t("customers.spent"), cents(c.spentCents, currency)],
    [t("customers.lastIn"), lastIn(c.lastAt, i18n.language)],
  ];
  return (
    <li className="rounded-3xl bg-surface p-4 sm:p-5">
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-[1.0625rem] font-semibold leading-snug">{c.name}</p>
          <p className="shrink-0 text-sm text-muted">{c.app ? t("customers.onApp") : t("common.walkIn")}</p>
        </div>
        <p className="truncate text-[0.9375rem] leading-snug text-muted">
          {c.phone ? (
            <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
              {c.phone}
            </a>
          ) : (
            c.email ?? t("customers.noContact")
          )}
        </p>
      </div>

      <div className="min-w-0">
        {c.rackets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {c.rackets.map((r) => (
              <span key={r} className="rounded-full bg-surface-2 px-3 py-1 text-sm">
                {r}
              </span>
            ))}
          </div>
        )}
        {due.map((d) => (
          <p key={d.label} className="mt-2 flex gap-2 text-[0.9375rem] font-medium leading-snug">
            <BellRing className="mt-px size-[1.125rem] shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              {t("customers.dueBadge", { label: d.label })}
              {d.daysLeft != null ? (d.daysLeft < 0 ? ` ${t("customers.daysOver", { n: Math.abs(d.daysLeft) })}` : ` ${t("customers.daysLeft", { n: d.daysLeft })}`) : ""}
            </span>
          </p>
        ))}
      </div>

      <dl className="mt-3 grid grid-cols-[3.5rem_1fr_1.3fr] gap-3">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="truncate text-[0.8125rem] text-muted">{label}</dt>
            <dd className="truncate text-[0.9375rem] font-semibold tabular">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  );
}
