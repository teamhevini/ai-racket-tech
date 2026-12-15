import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { Check, CreditCard, Info, Loader2 } from "lucide-react";
import { FREE_SHOP_MONTHLY_BOOKINGS, SHOP_PLANS } from "@shared/tiers";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { useRefreshMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";
import type { ShopMe } from "./types";
import { errMsg, invalidateShop, isPaymentsOff } from "./util";
import { Trans, useTranslation } from "react-i18next";

export function Billing({ data }: { data: ShopMe }) {
  const shop = data.shop!;
  const pro = shop.plan === "pro";
  const { t } = useTranslation("console");
  const PAYMENTS_OFF = t("billing.paymentsOff");
  const qc = useQueryClient();
  const refreshMe = useRefreshMe();
  const [, navigate] = useLocation();
  const [notice, setNotice] = React.useState<string | null>(null);
  const verifying = React.useRef(false);
  const sessionId = new URLSearchParams(window.location.search).get("session_id");

  const verify = useMutation({
    mutationFn: (id: string) => api("POST", "/api/shop/checkout/verify", { session_id: id }),
    onSuccess: async () => {
      toast.success(t("billing.welcome"), { description: t("billing.welcomeBody") });
      await Promise.all([refreshMe(), invalidateShop(qc)]);
    },
    onError: (e) => setNotice(isPaymentsOff(e) ? PAYMENTS_OFF : errMsg(e)),
    onSettled: () => navigate("/shop/billing", { replace: true }),
  });

  React.useEffect(() => {
    if (sessionId && !verifying.current) {
      verifying.current = true;
      verify.mutate(sessionId);
    }
  }, [sessionId, verify]);

  const redirect = (path: string) =>
    api<{ url: string | null }>("POST", path).then((r) => {
      if (!r.url) throw new Error(t("billing.stripeError"));
      window.location.href = r.url;
    });
  const checkout = useMutation({
    mutationFn: () => redirect("/api/shop/checkout"),
    onError: (e) => (isPaymentsOff(e) ? setNotice(PAYMENTS_OFF) : toast.error(errMsg(e))),
  });
  const portal = useMutation({
    mutationFn: () => redirect("/api/shop/billing-portal"),
    onError: (e) => (isPaymentsOff(e) ? setNotice(PAYMENTS_OFF) : toast.error(errMsg(e))),
  });

  const used = data.usage?.bookingsThisMonth ?? 0;
  const limit = data.usage?.limit ?? null;
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  return (
    <div className="space-y-8">
      {verify.isPending && (
        <Card className="flex items-center gap-3 p-5">
          <Loader2 className="size-5 animate-spin text-muted" /> {t("billing.confirming")}
        </Card>
      )}
      {notice && (
        <div className="flex items-start gap-3 rounded-2xl bg-hard-soft p-4 text-sm text-hard" role="status">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>{notice}</p>
        </div>
      )}

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">{t("billing.current")}</p>
            <p className="display mt-1 text-4xl">{pro ? SHOP_PLANS.pro.name : SHOP_PLANS.free.name}</p>
            <p className="mt-1 text-sm text-muted">{pro ? `${SHOP_PLANS.pro.price} ${t("billing.cadence.pro")}` : t("billing.freeForever")}</p>
          </div>
          {pro ? (
            <Button variant="outline" loading={portal.isPending} onClick={() => portal.mutate()} disabled={!shop.stripeCustomerId}>
              <CreditCard /> {t("billing.manage")}
            </Button>
          ) : (
            <Button size="lg" loading={checkout.isPending} onClick={() => checkout.mutate()}>
              {t("billing.upgrade")}
            </Button>
          )}
        </div>
        {!pro && limit != null && (
          <div className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span>
                <Trans t={t} i18nKey="billing.usage" values={{ used, limit }} components={{ b: <span className="font-mono font-semibold tabular" /> }} />
              </span>
              <span className="text-muted">{t("billing.walkInsUnlimited")}</span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
              <div className={cn("h-full rounded-full transition-[width] duration-700 ease-spring", pct >= 100 ? "bg-brand" : pct >= 75 ? "bg-clay" : "bg-grass")} style={{ width: `${pct}%` }} />
            </div>
            {pct >= 100 && <p className="mt-2 text-sm text-brand">{t("billing.limitReached")}</p>}
          </div>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {(["free", "pro"] as const).map((k) => {
          const p = SHOP_PLANS[k];
          const current = (k === "pro") === pro;
          return (
            <Card key={k} className={cn("relative flex flex-col p-6", k === "pro" && "bg-panel text-panel-ink")}>
              {k === "pro" && <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 size-48 rounded-full bg-ball/20 blur-3xl" />}
              <div className="relative flex items-center justify-between gap-2">
                <p className="display text-3xl">{p.name}</p>
                {current && <Badge tone={k === "pro" ? "ball" : "neutral"}>{t("billing.yourPlan")}</Badge>}
              </div>
              <p className="relative mt-3">
                <span className="font-mono text-4xl font-semibold tabular">{p.price}</span>
                <span className={cn("ml-1.5 text-sm", k === "pro" ? "text-panel-ink/60" : "text-muted")}>{t(`billing.cadence.${k}`)}</span>
              </p>
              <ul className="relative mt-5 space-y-2.5 text-sm">
                {p.features.map((f, i) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className={cn("mt-0.5 size-4 shrink-0", k === "pro" ? "text-ball" : "text-grass")} />
                    <span>{t(`billing.features.${k}.${i}`, { defaultValue: f, n: FREE_SHOP_MONTHLY_BOOKINGS })}</span>
                  </li>
                ))}
              </ul>
              {k === "pro" && !pro && (
                <Button variant="ball" size="lg" className="relative mt-6 w-full" loading={checkout.isPending} onClick={() => checkout.mutate()}>
                  {t("billing.upgradePrice", { price: p.price })}
                </Button>
              )}
            </Card>
          );
        })}
      </div>
      <p className="text-xs leading-relaxed text-muted">
        {t("billing.footnote", { n: FREE_SHOP_MONTHLY_BOOKINGS })}
      </p>
    </div>
  );
}
