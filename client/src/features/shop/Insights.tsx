import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { Check, Gift, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/rows";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ShopUpgrade } from "./ShopUpgrade";
import { cents } from "@/features/market/types";
import { Trans, useTranslation } from "react-i18next";
import type { Insights as InsightsData, Programs, ShopMe } from "./types";
import { errMsg, invalidateShop, isUpgrade } from "./util";

const monthName = new Intl.DateTimeFormat(undefined, { month: "short" });
const labelFor = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return monthName.format(new Date(y, m - 1, 15));
};

export function Insights() {
  const q = useQuery<InsightsData>({ queryKey: ["/api/shop/insights"], retry: false });
  const { t } = useTranslation("console");

  return (
    <div className="space-y-14">
      {q.isLoading ? (
        <div className="space-y-12">
          <Skeleton className="h-40 rounded-3xl lg:h-24" />
          <Skeleton className="h-80 rounded-3xl" />
        </div>
      ) : q.isError ? (
        isUpgrade(q.error) ? (
          <div className="space-y-4">
            <ShopUpgrade
              title={t("insights.upgradeTitle")}
              body={t("insights.upgradeBody")}
            />
            <div aria-hidden className="pointer-events-none grid select-none grid-cols-6 items-end gap-2 rounded-3xl bg-surface p-5 opacity-50 blur-[2px]">
              {[40, 55, 48, 70, 62, 85].map((h, i) => (
                <div key={i} className="rounded-t-lg bg-surface-2" style={{ height: h * 1.4 }} />
              ))}
            </div>
          </div>
        ) : (
          <EmptyState title={t("insights.loadError")} body={(q.error as Error).message} action={<Button onClick={() => q.refetch()}>{t("common.tryAgain")}</Button>} />
        )
      ) : (
        <ProInsights data={q.data!} />
      )}

      <SamplePrograms />
    </div>
  );
}

function ProInsights({ data }: { data: InsightsData }) {
  const { t, i18n } = useTranslation("console");
  const currency = useQuery<ShopMe>({ queryKey: ["/api/shop/me"] }).data?.shop?.currency ?? "USD";
  const money = (c: number) => cents(c, currency);
  const maxJobs = Math.max(1, ...data.monthly.map((m) => m.jobs));
  const total = data.monthly.reduce((s, m) => s + m.revenueCents, 0);
  const pct = new Intl.NumberFormat(i18n.language, { style: "percent" });
  const one = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // Sample payouts come from brands in US dollars, whatever the shop charges in.
  const stats: Array<[string, string, string?]> = [
    [t("insights.customers"), String(data.customers)],
    [t("insights.repeatRate"), data.repeatRate == null ? "—" : pct.format(data.repeatRate / 100), t("insights.repeatHint")],
    [t("insights.avgRating"), data.avgRating == null ? "—" : `${one.format(data.avgRating)}★`, t("insights.ratingHint")],
    [t("insights.payouts"), cents(data.samplePayoutCents), t("insights.installs", { count: data.sampleInstalls })],
  ];

  return (
    <div className="space-y-12">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-7 lg:grid-cols-4">
        {stats.map(([label, value, hint]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[0.9375rem] text-muted">{label}</dt>
            <dd className="display mt-1 text-[2.125rem] leading-none tabular">{value}</dd>
            {hint && <dd className="mt-1.5 text-[0.8125rem] leading-tight text-muted">{hint}</dd>}
          </div>
        ))}
      </dl>

      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[0.9375rem] text-muted">{t("insights.sixMonths")}</p>
            <h3 className="display text-[1.375rem] leading-tight">{t("insights.jobsRevenue")}</h3>
          </div>
          <p className="text-[0.9375rem] text-muted">
            <Trans t={t} i18nKey="insights.total" values={{ total: money(total) }} components={{ b: <span className="font-semibold tabular text-ink" /> }} />
          </p>
        </div>
        {data.monthly.length === 0 ? (
          <p className="mt-6 text-sm text-muted">{t("insights.chartEmpty")}</p>
        ) : (
          <div className="mt-8 flex h-56 items-end gap-3 sm:gap-6" role="list">
            {data.monthly.map((m) => (
              <div key={m.month} role="listitem" className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2" aria-label={t("insights.barAria", { month: labelFor(m.month), count: m.jobs, revenue: money(m.revenueCents) })}>
                <span className="text-sm font-semibold tabular">{m.jobs}</span>
                <div className="relative w-full max-w-14 overflow-hidden rounded-lg bg-ink/15 transition-[height] duration-700 ease-spring" style={{ height: `${(m.jobs / maxJobs) * 100}%`, minHeight: 6 }}>
                  <div className="absolute inset-x-0 bottom-0 bg-ink" style={{ height: `${m.jobs ? (m.app / m.jobs) * 100 : 0}%` }} />
                </div>
                <span className="text-xs text-muted">{labelFor(m.month)}</span>
                <span className="hidden text-xs tabular text-muted sm:block">{money(m.revenueCents)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 flex gap-5 text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-ink" /> {t("insights.legendApp")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-ink/15" /> {t("common.walkIn")}
          </span>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="p-5 pb-3 sm:p-6 sm:pb-3">
          <p className="text-[0.9375rem] text-muted">{t("insights.whatYouInstall")}</p>
          <h3 className="display text-[1.375rem] leading-tight">{t("insights.topStrings")}</h3>
        </div>
        {data.topStrings.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted">{t("insights.topEmpty")}</p>
        ) : (
          <table className="w-full text-[0.9375rem]">
            <thead>
              <tr className="border-b border-line text-left text-sm text-muted">
                <th className="px-5 py-2.5 font-medium sm:px-6">{t("insights.colString")}</th>
                <th className="px-3 py-2.5 text-right font-medium">{t("customers.jobs")}</th>
                <th className="px-5 py-2.5 text-right font-medium sm:px-6">{t("insights.colRating")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.topStrings.map((s, i) => (
                <tr key={`${s.brandName}-${s.model}`}>
                  <td className="flex items-center gap-3 px-5 py-3 sm:px-6">
                    <span className={cn("grid size-6 shrink-0 place-items-center rounded-md text-[0.8125rem] font-bold tabular", i === 0 ? "bg-ink text-bg" : "bg-surface-2 text-ink")}>{i + 1}</span>
                    <span className="min-w-0 font-medium leading-snug">
                      {s.brandName} {s.model}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-semibold tabular">{s.jobs}</td>
                  <td className="px-5 py-3 text-right sm:px-6">
                    {s.avgRating == null ? (
                      <span className="text-faint">—</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 tabular">
                        <Star className="size-3.5 fill-ink text-ink" /> {one.format(s.avgRating)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function SamplePrograms() {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const q = useQuery<Programs>({ queryKey: ["/api/shop/programs"] });
  const { t } = useTranslation("console");
  const toggle = useMutation({
    mutationFn: (v: { id: number; join: boolean }) => api("POST", `/api/shop/programs/${v.id}/${v.join ? "join" : "leave"}`),
    onSuccess: (_d, v) => {
      toast.success(v.join ? t("programs.joinedToast") : t("programs.leftToast"));
      invalidateShop(qc);
    },
    onError: (e) => {
      if (isUpgrade(e)) toast.error(errMsg(e), { action: { label: t("programs.upgrade"), onClick: () => navigate("/shop/billing") } });
      else toast.error(errMsg(e));
    },
  });

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[0.9375rem] text-muted">{t("programs.eyebrow")}</p>
          <h2 className="display text-[1.375rem] leading-tight">{t("programs.title")}</h2>
          <p className="mt-2 max-w-xl text-[0.9375rem] leading-relaxed text-muted">
            {t("programs.lead")}
          </p>
        </div>
      </div>
      {q.isLoading ? (
        <Skeleton className="h-40 rounded-3xl" />
      ) : q.isError ? (
        <EmptyState title={t("programs.loadError")} body={(q.error as Error).message} />
      ) : !q.data!.programs.length ? (
        <EmptyState icon={<Gift />} title={t("programs.emptyTitle")} body={t("programs.emptyBody")} />
      ) : (
        <>
          {!q.data!.pro && (
            <ShopUpgrade className="mb-3" title={t("programs.upgradeTitle")} body={t("programs.upgradeBody")} />
          )}
          <Rows>
            {q.data!.programs.map((p) => (
              <li key={p.id} className="px-4 py-5 sm:px-5 md:grid md:grid-cols-[1fr_auto] md:items-center md:gap-x-8">
                <div className="min-w-0">
                  <p className="text-sm text-muted">{p.brandName}</p>
                  <p className="text-[1.0625rem] font-semibold leading-snug">{p.title}</p>
                  <p className="text-[0.9375rem] leading-snug text-muted">
                    {p.string.brandName} {p.string.model} · <span className="capitalize">{t(`family.${p.string.family}`, { defaultValue: p.string.family })}</span>
                  </p>
                  {p.pitch && <p className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed">{p.pitch}</p>}
                </div>
                <div className="mt-4 flex items-center justify-between gap-4 md:mt-0 md:gap-8">
                  <p>
                    <span className="display text-[1.375rem] tabular">{cents(p.payoutCents)}</span> <span className="text-sm text-muted">{t("programs.perInstall")}</span>
                  </p>
                  <div className="flex items-center gap-3">
                    {p.joined && (
                      <span className="reveal inline-flex items-center gap-1 text-[0.9375rem] font-medium">
                        <Check className="size-4" aria-hidden /> {t("programs.joined")}
                      </span>
                    )}
                    <Button variant={p.joined ? "secondary" : "ink"} loading={toggle.isPending && toggle.variables?.id === p.id} onClick={() => toggle.mutate({ id: p.id, join: !p.joined })}>
                      {p.joined ? t("programs.leave") : t("programs.join")}
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </Rows>
          <p className="mt-3 text-sm text-muted">
            <Trans t={t} i18nKey="programs.feeNote" values={{ pct: q.data!.feePct }} components={{ a: <Link href="/shop/billing" className="underline underline-offset-2 hover:text-ink" /> }} />
          </p>
        </>
      )}
    </section>
  );
}
