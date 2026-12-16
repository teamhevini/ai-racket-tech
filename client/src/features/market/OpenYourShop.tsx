import { Wrench } from "lucide-react";
import { useTranslation } from "react-i18next";
import { GoCard } from "./bits";

/** The way in for a stringer who's browsing as a player. */
export function OpenYourShopCard({ className, title, body }: { className?: string; title?: string; body?: string }) {
  const { t } = useTranslation();
  return <GoCard href="/shop/new" icon={<Wrench />} title={title ?? t("menu.openShop")} body={body ?? t("menu.openShopBody")} className={className} />;
}
