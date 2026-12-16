import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Ticks } from "@/components/ui/rows";
import { useMe } from "@/hooks/use-me";
import { PLANS } from "@shared/tiers";
import { cn } from "@/lib/utils";
import { buyPath, planFeatureText } from "./plans";

/** Pro in one card: the price, what it adds, one button. Nothing for people who already pay. */
export function ProOffer({ className }: { className?: string }) {
  const { t } = useTranslation("pricing");
  const { me, signedIn, loading } = useMe();
  if (loading || (signedIn && me.tier !== "free")) return null;
  const buy = buyPath("pro");
  return (
    <section aria-labelledby="pro-offer" className={cn("rounded-3xl bg-surface p-5 sm:p-8", className)}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="pro-offer" className="display text-[1.625rem] leading-tight sm:text-4xl">
          {t("offer.title", { name: PLANS.pro.name })}
        </h2>
        <p className="shrink-0">
          <span className="display text-[2.25rem] leading-none tabular sm:text-5xl">{PLANS.pro.annualPrice}</span> <span className="text-[0.9375rem] text-muted">{t("common.perYear")}</span>
        </p>
      </div>
      <div className="mt-4">
        <Ticks items={PLANS.pro.featureKeys.map((k) => planFeatureText(k, t))} />
      </div>
      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
        <Button asChild size="lg" variant="ink">
          <Link href={signedIn ? buy : `/signup?next=${encodeURIComponent(buy)}`}>{t("page.get", { name: PLANS.pro.name })}</Link>
        </Button>
        <Button asChild size="lg" variant="secondary">
          <Link href="/pricing">{t("offer.compare")}</Link>
        </Button>
      </div>
      <p className="mt-3 text-center text-sm text-muted sm:text-left">{t("offer.cancel")}</p>
    </section>
  );
}
