import * as React from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { isGdpr } from "@shared/countries";
import { Button } from "@/components/ui/button";
import { useMe } from "@/hooks/use-me";

declare global {
  interface Window {
    __10isConsentNeeded?: boolean;
    __10isLoadAnalytics?: () => void;
  }
}

const KEY = "10is-analytics";

/**
 * GDPR and the UK's PECR: analytics cookies need a yes first. Shown to visitors in
 * Europe (by time zone, or a signed-in account in the UK, EU/EEA or Switzerland)
 * who haven't answered. "No" is as easy as "yes", and nothing loads until "yes".
 * Umami, the other analytics, uses no cookies and needs no banner.
 */
export function AnalyticsConsent() {
  const { t } = useTranslation();
  const { me } = useMe();
  const [answered, setAnswered] = React.useState(() => {
    try {
      return !!localStorage.getItem(KEY);
    } catch {
      return true;
    }
  });
  const needed = !answered && (window.__10isConsentNeeded || (me.country ? isGdpr(me.country) : false));
  if (!needed) return null;

  const answer = (v: "granted" | "denied") => {
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* private mode: ask again next time */
    }
    if (v === "granted") window.__10isLoadAnalytics?.();
    setAnswered(true);
  };

  return (
    <div role="dialog" aria-live="polite" aria-label={t("consent.title")} className="fixed inset-x-3 bottom-[calc(5.2rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-lg rounded-2xl bg-surface p-4 shadow-lift ring-1 ring-line md:bottom-6">
      <p className="font-semibold">{t("consent.title")}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {t("consent.body")}{" "}
        <Link href="/privacy#cookies" className="underline underline-offset-2">
          {t("consent.more")}
        </Link>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={() => answer("denied")}>
          {t("consent.decline")}
        </Button>
        <Button variant="ink" onClick={() => answer("granted")}>
          {t("consent.accept")}
        </Button>
      </div>
    </div>
  );
}
