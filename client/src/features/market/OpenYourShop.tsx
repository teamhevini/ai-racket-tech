import { Link } from "wouter";
import { ArrowRight, Wrench } from "lucide-react";
import { Card } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import { useTranslation } from "react-i18next";

/** The way in for a stringer who's browsing as a player. */
export function OpenYourShopCard({ className, title, body }: { className?: string; title?: string; body?: string }) {
  const { t } = useTranslation();
  return (
    <Link href="/shop/new" className={cn("group block", className)}>
      <Card className="flex h-full items-center gap-4 p-4 transition-all duration-300 ease-spring group-hover:shadow-lift">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ball text-ball-ink">
          <Wrench className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title ?? t("menu.openShop")}</p>
          <p className="text-sm text-muted">{body ?? t("menu.openShopBody")}</p>
        </div>
        <ArrowRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
      </Card>
    </Link>
  );
}
