import { Link } from "wouter";
import { ExternalLink, Info } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Card, Skeleton } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import { cents, stringName, type Offer, type WhereToBuyResponse } from "./types";
import { useTranslation } from "react-i18next";

export function AffiliateDisclosure({ className }: { className?: string }) {
  const { t } = useTranslation("market");
  return (
    <p className={cn("flex gap-2 text-sm leading-snug text-muted", className)}>
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>
        {t("offers.disclosure")}{" "}
        <Link href="/how-we-rank" className="font-medium text-ink underline underline-offset-2">
          {t("common.howWeRank")}
        </Link>
      </span>
    </p>
  );
}

/** Retailer offers, cheapest in-stock first (the server's order — never re-sorted by commission). */
export function OfferList({ offers, src, runId }: { offers: Offer[]; src: "recommendation" | "string-page"; runId?: number }) {
  const { t } = useTranslation("market");
  if (!offers.length) return <p className="text-sm text-muted">{t("offers.none")}</p>;
  return (
    <>
    {offers.some((o) => o.ownShop) && (
      <p className="mb-1 text-sm text-muted">{t("offers.ownShopNote")}</p>
    )}
    <ul className="divide-y divide-line">
      {offers.map((o, i) => {
        const href = `/api/go/offer/${o.id}?${runId ? `run=${runId}&` : ""}src=${src}`;
        return (
          <li key={o.id}>
            <a
              href={href}
              target="_blank"
              rel="sponsored noopener"
              className="group flex min-h-[3.25rem] items-center justify-between gap-3 py-2.5"
            >
              <span className="min-w-0">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium group-hover:underline">{o.retailer}</span>
                  {o.ownShop && (
                    <span className="shrink-0 rounded-md bg-ink px-1.5 py-1 text-xs font-semibold leading-none text-bg" title={t("offers.ownShopTitle")}>
                      {t("offers.ownShop")}
                    </span>
                  )}
                </span>
                <span className={cn("text-sm", o.inStock ? "text-muted" : "text-faint")}>
                  {o.inStock ? (i === 0 ? t("offers.inStockLowest") : t("offers.inStock")) : t("offers.outOfStock")}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-[1.0625rem] font-semibold tabular">{cents(o.priceCents)}</span>
                <ExternalLink className="size-4 text-muted" aria-hidden />
                <span className="sr-only">{t("offers.opensRetailer")}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
    </>
  );
}

/** "Where to buy" for the AI's pick on a recommendation. Hidden when nothing in the catalogue matches. */
export function WhereToBuy({ runId }: { runId: number }) {
  const { t } = useTranslation("market");
  const q = useQuery<WhereToBuyResponse>({ queryKey: [`/api/recommendation-runs/${runId}/where-to-buy`] });
  if (q.isLoading) return <Skeleton className="mb-12 h-40 w-full rounded-3xl" />;
  const list = q.data?.strings ?? [];
  if (!list.length) return null;
  return (
    <section className="mb-12" aria-labelledby="where-to-buy">
      <p id="where-to-buy" className="display mb-4 text-[1.375rem] leading-tight">
        {t("offers.whereToBuy")}
      </p>
      <div className="space-y-3">
        {list.map((s) => (
          <Card key={s.id} className="p-5">
            <div className="mb-1 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/strings/${s.id}`} className="text-[1.0625rem] font-semibold hover:underline">
                  {stringName(s)}
                </Link>
                <p className="text-sm capitalize text-muted">{s.family}</p>
              </div>
            </div>
            <OfferList offers={s.offers} src="recommendation" runId={runId} />
          </Card>
        ))}
      </div>
      <AffiliateDisclosure className="mt-3" />
    </section>
  );
}
