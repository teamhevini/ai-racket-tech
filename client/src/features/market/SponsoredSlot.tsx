import * as React from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowRight, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { cents, type SponsoredPlacement } from "./types";
import { useTranslation } from "react-i18next";

/**
 * The one paid placement on a recommendation. Rendered after the AI's pick and
 * its alternatives, never inside or above them. Clearly labelled "Sponsored"
 * (FTC: clear and conspicuous). Paid players never see it.
 */
export function SponsoredSlot({ runId }: { runId: number }) {
  const { ent } = useMe();
  const { t } = useTranslation("market");
  const [, navigate] = useLocation();
  const [why, setWhy] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const q = useQuery<{ placement: SponsoredPlacement | null; reason: string }>({
    queryKey: [`/api/recommendation-runs/${runId}/sponsored`],
    enabled: !ent.adFree,
    staleTime: Infinity,
  });
  const p = q.data?.placement;
  if (ent.adFree || !p) return null;

  async function open() {
    if (!p) return;
    setBusy(true);
    try {
      const r = await api<{ code: string; stringId: number }>("POST", `/api/sponsored/${p.campaignId}/click`, { runId });
      navigate(`/strings/${r.stringId}?ref=${encodeURIComponent(r.code)}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("sponsored.openError"));
      setBusy(false);
    }
  }

  return (
    <aside aria-label={t("sponsored.aria", { paidBy: p.paidBy })} className="mb-12 rounded-3xl bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center rounded-lg bg-ink px-2.5 py-1.5 text-sm font-bold leading-none text-bg">{t("sponsored.label")}</span>
        <span className="text-[0.9375rem] font-medium text-ink">{t("sponsored.paidBy", { paidBy: p.paidBy })}</span>
      </div>

      <h3 className="display mt-4 text-[1.375rem] leading-tight">{p.headline}</h3>
      <p className="mt-2 text-[0.9375rem] font-semibold leading-snug">
        {p.string.brandName} {p.string.model}
        <span className="font-normal text-muted">
          {" "}
          · <span className="capitalize">{p.string.family}</span>
          {p.string.gauges ? ` · ${p.string.gauges}` : ""}
          {p.string.setPriceCents ? ` · ${t("common.perSet", { price: cents(p.string.setPriceCents) })}` : ""}
        </span>
      </p>
      {p.string.description && <p className="mt-2 line-clamp-3 text-[0.9375rem] leading-normal text-muted">{p.string.description}</p>}

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button variant="secondary" size="lg" onClick={open} loading={busy} className="sm:flex-1">
          {t("sponsored.see", { model: p.string.model })} <ArrowRight />
        </Button>
        <Button variant="ghost" size="lg" aria-expanded={why} onClick={() => setWhy((w) => !w)}>
          {t("sponsored.why")}
          <ChevronDown className={cn("transition-transform", why && "rotate-180")} />
        </Button>
      </div>

      {why && (
        <div className="grow-down mt-4 border-t border-line pt-4 text-[0.9375rem]">
          {p.whyShown.length > 0 && (
            <ul className="mb-3 list-disc space-y-1 pl-5 text-muted">
              {p.whyShown.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          <p className="leading-relaxed">{p.disclosure}</p>
          <p className="mt-2 text-muted">
            {t("sponsored.neverForSale")}{" "}
            <Link href="/how-we-rank" className="font-medium text-ink underline underline-offset-2">
              {t("common.howWeRank")}
            </Link>
          </p>
        </div>
      )}
    </aside>
  );
}
