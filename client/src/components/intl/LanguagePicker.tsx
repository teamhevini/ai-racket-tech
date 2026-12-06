import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import { LOCALES, LOCALE_NAMES, isLocale } from "@shared/locales";
import { setLocale } from "@/i18n";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

/** A small native select: each language in its own words, so anyone can find theirs. */
export function LanguagePicker({ className, compact }: { className?: string; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const { signedIn } = useMe();
  return (
    <label className={cn("relative inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink", className)}>
      <Globe className="size-4 shrink-0" aria-hidden />
      <span className="sr-only">{t("lang.label")}</span>
      <select
        value={isLocale(i18n.language) ? i18n.language : "en"}
        onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value, { signedIn })}
        className={cn("cursor-pointer appearance-none bg-transparent pr-1 font-medium focus:outline-none", compact ? "text-sm" : "text-[0.9375rem]")}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
