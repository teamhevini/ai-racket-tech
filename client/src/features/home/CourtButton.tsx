import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Navy card to the court booking preview. Court booking isn't open: /courts is example data only. */
export function CourtButton({ className }: { className?: string }) {
  const { t } = useTranslation("home");
  return (
    <Link
      href="/courts"
      className={cn("relative flex min-h-[6.5rem] items-center overflow-hidden rounded-3xl bg-navy px-5 py-4 text-white transition-transform duration-150 ease-ios active:scale-[0.985]", className)}
    >
      <svg viewBox="0 0 200 104" fill="none" aria-hidden className="absolute -right-8 -top-1 w-[13rem] -rotate-[8deg] stroke-navy-line opacity-70" strokeWidth="1.6">
        <path d="M4 4H196V100H4zM4 16H196M4 88H196M52 16V88M148 16V88M52 52H148M100 0V104" />
      </svg>
      <span className="relative">
        <span className="block text-[1.1875rem] font-medium leading-tight">{t("court.title")}</span>
        <span className="block text-[0.9375rem] text-navy-muted">{t("court.soon")}</span>
        <span className="mt-1.5 flex items-center gap-1 text-[0.9375rem] font-medium">
          {t("court.preview")} <ChevronRight className="size-4" aria-hidden />
        </span>
      </span>
    </Link>
  );
}
