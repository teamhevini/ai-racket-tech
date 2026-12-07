import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { BellRing, Search, Smartphone, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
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
      <div className="grid gap-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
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
        <Card className="flex gap-4 p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-grass-soft text-grass">
            <BellRing className="size-5" />
          </span>
          <div>
            <p className="font-semibold">
              {dueCount ? t("customers.due", { count: dueCount }) : t("customers.noneDue")}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {t("customers.dueBody")}
            </p>
          </div>
        </Card>
      ) : (
        <ShopUpgrade
          title={t("customers.upgradeTitle")}
          body={t("customers.upgradeBody")}
        />
      )}

      {customers.length > 0 && (
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("customers.searchPlaceholder")} className="pl-11" aria-label={t("customers.searchAria")} />
        </div>
      )}

      {customers.length === 0 ? (
        <EmptyState icon={<Users />} title={t("customers.emptyTitle")} body={t("customers.emptyBody")} />
      ) : list.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">{t("customers.noMatch", { search })}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((c, i) => (
            <li key={c.key} className="animate-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
              <CustomerCard c={c} pro={pro} currency={currency} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CustomerCard({ c, pro, currency }: { c: Customer; pro: boolean; currency: string }) {
  const { t, i18n } = useTranslation("console");
  const due = c.due ?? [];
  return (
    <Card className={cn("h-full p-5", due.length > 0 && "ring-clay/40")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold">{c.name}</p>
          <p className="truncate text-sm text-muted">
            {c.phone ? (
              <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="hover:text-ink">
                {c.phone}
              </a>
            ) : (
              c.email ?? t("customers.noContact")
            )}
          </p>
        </div>
        {c.app ? (
          <Badge tone="grass">
            <Smartphone className="size-3" /> {t("customers.onApp")}
          </Badge>
        ) : (
          <Badge>{t("common.walkIn")}</Badge>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3">
        <div>
          <dt className="text-xs text-muted">{t("customers.jobs")}</dt>
          <dd className="font-mono text-lg font-semibold tabular">{c.jobs}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t("customers.spent")}</dt>
          <dd className="font-mono text-lg font-semibold tabular">{cents(c.spentCents, currency)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t("customers.lastIn")}</dt>
          <dd className="truncate text-sm font-medium leading-7">{lastIn(c.lastAt, i18n.language)}</dd>
        </div>
      </dl>

      {c.rackets.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {c.rackets.map((r) => (
            <span key={r} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink">
              {r}
            </span>
          ))}
        </div>
      )}

      {pro && due.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
          {due.map((d) => (
            <Badge key={d.label} tone={d.status === "overdue" ? "brand" : "clay"}>
              <BellRing className="size-3" /> {t("customers.dueBadge", { label: d.label })}
              {d.daysLeft != null ? (d.daysLeft < 0 ? ` ${t("customers.daysOver", { n: Math.abs(d.daysLeft) })}` : ` ${t("customers.daysLeft", { n: d.daysLeft })}`) : ""}
            </Badge>
          ))}
        </div>
      )}
    </Card>
  );
}
