import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { Check, Info, Loader2 } from "lucide-react";
import { FREE_SHOP_MONTHLY_BOOKINGS, SHOP_PLANS } from "@shared/tiers";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/surface";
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
    <div className="space-y-12">
      {verify.isPending && (
        <Card className="flex items-center gap-3 p-5">
          <Loader2 className="size-5 animate-spin text-muted" /> {t("billing.confirming")}
        </Card>
      )}
      {notice && (
        <div className="flex items-start gap-3 text-[0.9375rem]" role="status">
          <Info className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          <p>{notice}</p>
        </div>
      )}

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[0.9375rem] text-muted">{t("billing.current")}</p>
            <p className="display mt-1 text-[2.125rem] leading-[1.1]">{pro ? SHOP_PLANS.pro.name : SHOP_PLANS.free.name}</p>
            <p className="mt-1 text-[0.9375rem] text-muted">{pro ? `${SHOP_PLANS.pro.price} ${t("billing.cadence.pro")}` : t("billing.freeForever")}</p>
          </div>
          {pro ? (
            <Button variant="secondary" loading={portal.isPending} onClick={() => portal.mutate()} disabled={!shop.stripeCustomerId}>
              {t("billing.manage")}
            </Button>
          ) : (
            <Button size="lg" loading={checkout.isPending} onClick={() => checkout.mutate()}>
              {t("billing.upgrade")}
            </Button>
          )}
        </div>
        {!pro && limit != null && (
          <div className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[0.9375rem]">
              <span>
                <Trans t={t} i18nKey="billing.usage" values={{ used, limit }} components={{ b: <span className="font-semibold tabular" /> }} />
              </span>
              <span className="text-muted">{t("billing.walkInsUnlimited")}</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
              <div className={cn("h-full rounded-full transition-[width] duration-700 ease-spring", pct >= 100 ? "bg-mark" : "bg-ink")} style={{ width: `${pct}%` }} />
            </div>
            {pct >= 100 && <p className="mt-3 text-[0.9375rem] text-danger">{t("billing.limitReached")}</p>}
          </div>
        )}
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        {(["free", "pro"] as const).map((k) => {
          const p = SHOP_PLANS[k];
          const current = (k === "pro") === pro;
          return (
            <Card key={k} className="flex flex-col p-5 sm:p-6">
              <div className="flex min-h-7 items-center justify-between gap-2">
                <h2 className="display text-[1.375rem] leading-tight">{p.name}</h2>
                {current && <span className="rounded-lg bg-ink px-2 py-1 text-xs font-semibold leading-none text-bg">{t("billing.yourPlan")}</span>}
              </div>
              <p className="mt-4 flex items-baseline gap-1.5">
                <span className="display text-[3.5rem] leading-none tabular">{p.price}</span>
                <span className="text-[0.9375rem] text-muted">{t(`billing.cadence.${k}`)}</span>
              </p>
              <ul className="mt-6 space-y-3 text-[0.9375rem] leading-snug">
                {p.features.map((f, i) => (
                  <li key={f} className="flex gap-3">
                    <Check className="mt-px size-[1.125rem] shrink-0 text-muted" aria-hidden />
                    <span>{t(`billing.features.${k}.${i}`, { defaultValue: f, n: FREE_SHOP_MONTHLY_BOOKINGS })}</span>
                  </li>
                ))}
              </ul>
              {k === "pro" && !pro && (
                <Button variant="ink" size="lg" className="mt-6 w-full" loading={checkout.isPending} onClick={() => checkout.mutate()}>
                  {t("billing.upgradePrice", { price: p.price })}
                </Button>
              )}
            </Card>
          );
        })}
      </div>
      <p className="-mt-8 text-sm leading-relaxed text-muted">
        {t("billing.footnote", { n: FREE_SHOP_MONTHLY_BOOKINGS })}
      </p>
    </div>
  );
}
