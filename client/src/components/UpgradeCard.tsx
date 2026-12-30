import { Link } from "wouter";
import { Lock, Tag } from "lucide-react";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";
import { HEVINI_PERK } from "@shared/tiers";
import { useTranslation } from "react-i18next";

/**
 * Inline, friendly upsell shown wherever a free plan hits a limit. Every one also carries the
 * Hevini member perk, because it's the part of Pro that pays for itself.
 */
export function UpgradeCard({
  title,
  body,
  className,
  compact,
}: {
  title: string;
  body: string;
  className?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation("pricing");
  const perk = t("perk.short", { amount: HEVINI_PERK.member.amount, shop: HEVINI_PERK.shopName, min: HEVINI_PERK.member.minOrder });
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-3xl bg-surface p-5",
        compact ? "flex items-center gap-4" : "sm:flex sm:items-center sm:gap-6",
        className,
      )}
    >
      <div className="relative flex min-w-0 flex-1 gap-3">
        <Lock className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0">
          <p className="text-[1.0625rem] font-semibold leading-snug">{title}</p>
          <p className="mt-0.5 text-[0.9375rem] leading-snug text-muted">{body}</p>
          <p className="mt-2 flex items-start gap-1.5 text-sm text-muted">
            <Tag className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>{t("upgrade.also", { perk })}</span>
          </p>
        </div>
      </div>
      <Button asChild variant="secondary" className={cn("relative shrink-0", !compact && "mt-4 w-full sm:mt-0 sm:w-auto")}>
        <Link href="/pricing">{t("upgrade.seePlans")}</Link>
      </Button>
    </div>
  );
}
