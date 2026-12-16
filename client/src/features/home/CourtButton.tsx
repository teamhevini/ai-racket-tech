import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { OpenArrow } from "@/components/motion";
import { cn } from "@/lib/utils";

/** The way to the court booking preview. Court booking isn't open: /courts is example data only. */
export function CourtButton({ className }: { className?: string }) {
  const { t } = useTranslation("home");
  return (
    <Link href="/courts" className={cn("lift relative flex min-h-[6rem] items-center overflow-hidden rounded-3xl bg-surface px-4 py-4 lg:px-5", className)}>
      <svg viewBox="0 0 200 104" fill="none" aria-hidden className="absolute -right-6 top-1/2 w-[10.5rem] -translate-y-1/2 stroke-ink/20" strokeWidth="1.6">
        <path d="M4 4H196V100H4zM4 16H196M4 88H196M52 16V88M148 16V88M52 52H148M100 0V104" />
      </svg>
      <span className="relative">
        <span className="block font-semibold leading-tight">{t("court.title")}</span>
        <span className="block text-[0.9375rem] text-muted">{t("court.soon")}</span>
        <span className="mt-1.5 flex items-center gap-1 text-[0.9375rem] font-medium">
          {t("court.preview")} <OpenArrow />
        </span>
      </span>
    </Link>
  );
}
