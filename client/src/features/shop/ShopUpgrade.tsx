import { Link } from "wouter";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

/** Shop Pro upsell, styled like the player app's UpgradeCard but pointing at shop billing. */
export function ShopUpgrade({ title, body, className, compact }: { title: string; body: string; className?: string; compact?: boolean }) {
  const { t } = useTranslation("console");
  return (
    <div className={cn("rounded-3xl", compact ? "bg-surface-2 p-4" : "bg-surface p-5 sm:flex sm:items-center sm:gap-8 sm:p-6", className)}>
      <div className="flex min-w-0 flex-1 gap-3">
        <Lock className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0">
          <p className="text-[1.0625rem] font-semibold leading-snug">{title}</p>
          <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">{body}</p>
        </div>
      </div>
      <Button asChild variant="ink" className={cn("mt-4 shrink-0", compact ? "ml-8" : "w-full sm:mt-0 sm:w-auto")}>
        <Link href="/shop/billing">{t("upgrade.cta")}</Link>
      </Button>
    </div>
  );
}
