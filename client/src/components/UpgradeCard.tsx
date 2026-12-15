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
        "relative overflow-hidden rounded-2xl bg-panel p-5 text-panel-ink",
        compact ? "flex items-center gap-4" : "sm:flex sm:items-center sm:gap-6",
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-ball/25 blur-2xl"
      />
      <div className="relative flex min-w-0 flex-1 gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ball text-ball-ink">
          <Lock className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="font-semibold">{title}</p>
          <p className="mt-0.5 text-sm text-panel-ink/70">{body}</p>
          <p className="mt-2 inline-flex items-start gap-1.5 rounded-xl bg-ball px-2.5 py-1.5 text-xs font-semibold text-ball-ink">
            <Tag className="mt-px size-3.5 shrink-0" aria-hidden />
            <span>{t("upgrade.also", { perk })}</span>
          </p>
        </div>
      </div>
      <Button asChild variant="ball" size="sm" className={cn("relative shrink-0", !compact && "mt-4 w-full sm:mt-0 sm:w-auto")}>
        <Link href="/pricing">{t("upgrade.seePlans")}</Link>
      </Button>
    </div>
  );
}
