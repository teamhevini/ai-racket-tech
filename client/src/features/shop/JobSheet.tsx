import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, Check, Copy, Lock, Mail, MessageSquare, MonitorPlay, Phone, Send, ShieldOff, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Textarea, UnitInput } from "@/components/ui/field";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { SwapText } from "@/components/motion";
import { Skeleton } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ShopUpgrade } from "./ShopUpgrade";
import { cents } from "@/features/market/types";
import { Trans, useTranslation } from "react-i18next";
import type { Booking, JobDetail, ShopMe } from "./types";
import { PRIMARY_NEXT, dueLabel, errMsg, formatDateTime, invalidateShop, stringText, tensionText, useSetStatus } from "./util";

/** stringText is already in the reader's language; kept so call sites stay simple. */
export const notSet = (text: string, _t?: (k: string) => string) => text;

/** The shop's own currency, from the console's cached /api/shop/me. */
export function useShopCurrency() {
  return useQuery<ShopMe>({ queryKey: ["/api/shop/me"] }).data?.shop?.currency ?? "USD";
}

/** dueLabel in the reader's language: "due in 3h", "overdue 2h", "due Thu". Same thresholds as util.dueLabel. */
export function useDueText() {
  const { t, i18n } = useTranslation("console");
  return React.useCallback(
    (dueAt: string, now = Date.now()) => {
      const base = dueLabel(dueAt, now);
      const diff = new Date(dueAt).getTime() - now;
      const mins = Math.round(Math.abs(diff) / 60_000);
      const span = mins < 60 ? t("due.m", { n: Math.max(mins, 1) }) : mins < 60 * 36 ? t("due.h", { n: Math.round(mins / 60) }) : t("due.d", { n: Math.round(mins / 1440) });
      let text: string;
      if (diff < 0) text = t("due.overdue", { span });
      else if (diff >= 36 * 3_600_000 && diff < 6 * 86_400_000) text = t("due.day", { day: new Intl.DateTimeFormat(i18n.language, { weekday: "short" }).format(new Date(dueAt)) });
      else text = t("due.in", { span });
      return { ...base, text };
    },
    [t, i18n.language],
  );
}

export function JobSheet({ id, onClose, onMachine }: { id: number | null; onClose: () => void; onMachine: (id: number) => void }) {
  const open = id != null;
  const q = useQuery<JobDetail>({ queryKey: [`/api/shop/bookings/${id}`], enabled: open });
  const d = q.data;
  const b = d?.booking;
  const setStatus = useSetStatus();
  const [confirm, setConfirm] = React.useState<null | "declined" | "cancelled">(null);
  const { t } = useTranslation("console");

  const primary = b ? PRIMARY_NEXT[b.status] : undefined;
  const canMachine = b && (b.status === "accepted" || b.status === "in_progress");

  const move = (status: Booking["status"]) => b && setStatus.mutate({ id: b.id, status, name: b.customerName, app: !!b.playerUserId }, { onSuccess: () => status !== "in_progress" && onClose() });

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(v) => !v && onClose()}
        title={b ? b.customerName : t("job.title")}
        description={b ? `${b.racketLabel} · ${t(`status.${b.status}`)}` : undefined}
        footer={
          b && (primary || canMachine) ? (
            <div className="flex gap-2">
              {canMachine && (
                <Button variant="secondary" size="lg" className="shrink-0 px-5" onClick={() => onMachine(b.id)}>
                  <MonitorPlay /> {t("machine.title")}
                </Button>
              )}
              {primary && (
                <Button size="lg" className="flex-1" loading={setStatus.isPending} onClick={() => move(primary.to)}>
                  {t(`next.${b.status}`, { defaultValue: primary.label })}
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {q.isLoading || !d || !b ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-48" />
            <Skeleton className="h-24 rounded-3xl" />
            <Skeleton className="h-40 rounded-3xl" />
          </div>
        ) : (
          <div className="space-y-9 pb-2">
            <TensionPanel detail={d} />

            {d.sample && (
              <div className="flex items-start gap-3">
                <Sparkles className="size-5 shrink-0 text-ink" strokeWidth={1.75} aria-hidden />
                <p className="text-sm">
                  <Trans
                    t={t}
                    i18nKey="job.sample"
                    values={{ title: d.sample.title, amount: cents(d.sample.payoutCents) }}
                    components={{ b: <span className="font-semibold" />, n: <span className="font-semibold tabular" /> }}
                  />
                </p>
              </div>
            )}

            {b.notes && (
              <section>
                <h3 className="mb-2 text-[1.0625rem] font-semibold">{t("job.fromPlayer")}</h3>
                <blockquote className="text-[1.0625rem] leading-relaxed">{t("common.quoted", { text: b.notes })}</blockquote>
              </section>
            )}

            <ShopFields key={b.id} booking={b} />

            <section>
              <h3 className="mb-2 text-[1.0625rem] font-semibold">{t("job.customer")}</h3>
              <div className="flex flex-wrap gap-2">
                {b.customerPhone && (
                  <Button asChild variant="secondary">
                    <a href={`tel:${b.customerPhone.replace(/[^\d+]/g, "")}`}>
                      <Phone /> {b.customerPhone}
                    </a>
                  </Button>
                )}
                {b.customerEmail && (
                  <Button asChild variant="secondary">
                    <a href={`mailto:${b.customerEmail}`}>
                      <Mail /> {t("job.email")}
                    </a>
                  </Button>
                )}
                {!b.customerPhone && !b.customerEmail && <p className="text-sm text-muted">{t("job.noContact")}</p>}
              </div>
              <p className="mt-2 text-xs text-muted">
                {b.source === "walk-in"
                  ? b.playerUserId
                    ? t("job.walkInLinked")
                    : t("job.walkIn")
                  : t("job.viaApp")}
              </p>
            </section>

            {d.claim && <ClaimLink claim={d.claim} booking={b} />}

            <Timeline booking={b} />
            <HistorySection detail={d} />

            {(d.next.includes("declined") || d.next.includes("cancelled")) && (
              <div>
                <Button variant="danger" className="w-full" onClick={() => setConfirm(d.next.includes("declined") ? "declined" : "cancelled")}>
                  {d.next.includes("declined") ? t("job.declineRequest") : t("job.cancelJob")}
                </Button>
              </div>
            )}
          </div>
        )}
      </Sheet>
      <ConfirmSheet
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title={confirm === "declined" ? t("job.declineConfirm") : t("job.cancelConfirm")}
        body={b?.playerUserId ? t("job.confirmApp") : t("job.confirmWalkIn")}
        confirmLabel={confirm === "declined" ? t("job.decline") : t("job.cancelJob")}
        loading={setStatus.isPending}
        onConfirm={() => {
          if (!b || !confirm) return;
          setStatus.mutate({ id: b.id, status: confirm, name: b.customerName, app: !!b.playerUserId }, { onSuccess: () => (setConfirm(null), onClose()) });
        }}
      />
    </>
  );
}

function TensionPanel({ detail }: { detail: JobDetail }) {
  const b = detail.booking;
  const { t } = useTranslation("console");
  const tension = tensionText(b.tensionMains, b.tensionCrosses);
  const due = useDueText()(b.dueAt);
  const active = ["requested", "accepted", "in_progress"].includes(b.status);
  const r = detail.racket;
  const rows: Array<[string, React.ReactNode]> = [
    [t("job.mains"), b.mains ?? "—"],
    [t("job.crosses"), b.crosses ?? b.mains ?? "—"],
    [t("job.gauge"), b.gauge ?? "—"],
    [t("job.pattern"), r?.stringPattern ?? "—"],
    [t("job.droppedOff"), formatDateTime(b.dropOffAt)],
    [t("job.due"), formatDateTime(b.dueAt)],
  ];
  return (
    <section>
      <div className="flex items-end gap-2">
        <span className="display -ml-[0.04em] text-[5.5rem] leading-[0.85] tabular">{tension ?? "—"}</span>
        {tension && <span className="text-lg text-muted">lbs</span>}
      </div>
      <p className="mt-4 text-xl font-semibold leading-snug">{notSet(stringText({ ...b, string: detail.string }), t)}</p>
      {r && (r.brand || r.model) && (
        <p className="text-[0.9375rem] text-muted">
          {[r.brand, r.model].filter(Boolean).join(" ")}
          {r.headSize ? ` · ${t("job.headSize", { n: r.headSize })}` : ""}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem] empty:hidden">
        {b.rush && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-ink px-1.5 py-1 text-xs font-semibold leading-none text-bg">
            <Zap className="size-3" aria-hidden /> {t("common.rush")}
          </span>
        )}
        {active && <span className={cn("font-semibold tabular", due.overdue ? "text-danger" : "text-ink")}>{due.text}</span>}
        {b.playerSuppliesString && <span className="text-muted">· {t("common.ownString")}</span>}
      </div>
      <dl className="mt-5 divide-y divide-line border-y border-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex min-h-11 items-baseline justify-between gap-4 py-2.5 text-[0.9375rem]">
            <dt className="shrink-0 text-muted">{k}</dt>
            <dd className="min-w-0 text-right font-medium tabular">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ShopFields({ booking }: { booking: Booking }) {
  const qc = useQueryClient();
  const { t } = useTranslation("console");
  const currency = useShopCurrency();
  const [notes, setNotes] = React.useState(booking.shopNotes ?? "");
  const [price, setPrice] = React.useState(booking.priceCents != null ? (booking.priceCents / 100).toFixed(2) : "");
  const dirty = notes !== (booking.shopNotes ?? "") || price !== (booking.priceCents != null ? (booking.priceCents / 100).toFixed(2) : "");
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { shopNotes: notes.trim() || null };
      const p = parseFloat(price);
      if (price.trim() && Number.isFinite(p)) body.priceCents = Math.round(p * 100);
      return api("PATCH", `/api/shop/bookings/${booking.id}`, body);
    },
    onSuccess: () => {
      toast.success(t("job.updated"));
      invalidateShop(qc);
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <section className="space-y-4">
      <Field label={t("job.shopNotes")} hint={t("job.shopNotesHint")}>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("job.shopNotesPlaceholder")} maxLength={600} />
      </Field>
      <div className="flex items-end gap-3">
        <Field label={t("job.price")} className="flex-1">
          <UnitInput unit={currency} value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0.00" />
        </Field>
        <Button variant="ink" className="h-[3.125rem]" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate()}>
          {t("job.save")}
        </Button>
      </div>
    </section>
  );
}

function Timeline({ booking }: { booking: Booking }) {
  const log = [...booking.statusLog].reverse();
  const { t } = useTranslation("console");
  if (!log.length) return null;
  return (
    <section>
      <h3 className="mb-3 text-[1.0625rem] font-semibold">{t("job.timeline")}</h3>
      <ol className="relative space-y-4 border-l border-line pl-5">
        {log.map((e, i) => (
          <li key={`${e.at}-${i}`} className="relative">
            <span className={cn("absolute -left-[1.6rem] top-1 size-2.5 rounded-full ring-4 ring-surface", i === 0 ? "bg-ink" : "bg-line")} />
            <p className="text-sm font-medium">{t(`status.${e.status}`)}</p>
            <p className="text-xs text-muted">
              {formatDateTime(e.at)}
              {e.note ? ` · ${e.note}` : ""}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HistorySection({ detail }: { detail: JobDetail }) {
  const { atThisShop, fullHistory, historyState } = detail;
  const { t } = useTranslation("console");
  return (
    <section className="space-y-4">
      <h3 className="text-[1.0625rem] font-semibold">{t("job.history")}</h3>

      <div>
        <p className="text-sm text-muted">{t("job.atYourShop")}</p>
        {atThisShop.length === 0 ? (
          <p className="mt-1 text-[0.9375rem]">{t("job.firstTime")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {atThisShop.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[0.9375rem] font-medium">{notSet(stringText(h), t)}</p>
                  <p className="truncate text-sm text-muted">
                    {formatShortDate(h.dropOffAt)}
                    {h.shopNotes ? ` · ${h.shopNotes}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-[1.0625rem] font-semibold tabular">{tensionText(h.tensionMains, h.tensionCrosses) ?? "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {historyState === "shared" && fullHistory && (
        <div>
          <p className="text-sm text-muted">
            {t("job.fullHistory")} · {t("job.sharedByPlayer")}
          </p>
          {fullHistory.length === 0 ? (
            <p className="mt-1 text-[0.9375rem]">{t("job.noEarlier")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {fullHistory.map((h) => (
                <li key={h.id} className="flex items-center justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[0.9375rem] font-medium">{[h.mains, h.crosses && h.crosses !== h.mains ? h.crosses : null].filter(Boolean).join(" / ") || t("job.unknownString")}</p>
                    <p className="truncate text-sm text-muted">
                      {formatShortDate(h.strungAt)} · {h.stringerName ?? t("job.unknownStringer")}
                      {h.rating ? ` · ${t("job.rated", { n: h.rating })}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-[1.0625rem] font-semibold tabular">{tensionText(h.tensionMains, h.tensionCrosses) ?? "—"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {historyState === "locked" && (
        <ShopUpgrade compact title={t("job.lockedTitle")} body={t("job.lockedBody")} />
      )}
      {historyState === "not-shared" && (
        <p className="flex items-start gap-2 text-sm text-muted">
          <ShieldOff className="size-4 shrink-0" /> {t("job.private")}
        </p>
      )}
      {historyState === "none" && !atThisShop.length && (
        <p className="flex items-start gap-2 text-sm text-muted">
          <Lock className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} /> {t("job.historyHint")}
        </p>
      )}
    </section>
  );
}

/** Walk-ins: send the customer a link that puts this racket in their 10IS bag, so reminders bring them back here. */
function ClaimLink({ claim, booking }: { claim: NonNullable<JobDetail["claim"]>; booking: Booking }) {
  const [copied, setCopied] = React.useState(false);
  const { t } = useTranslation("console");
  if (claim.claimed) {
    return (
      <p className="flex items-start gap-3 text-[0.9375rem] leading-relaxed">
        <BellRing className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden /> {t("claim.claimed", { name: booking.customerName.split(" ")[0] })}
      </p>
    );
  }
  const first = booking.customerName.split(" ")[0];
  const canShare = typeof navigator !== "undefined" && !!navigator.share;
  const sms = booking.customerPhone ? `sms:${booking.customerPhone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(claim.message)}` : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(claim.message);
      setCopied(true);
      toast.success(t("claim.copied"), { description: t("claim.copiedBody", { name: first }) });
    } catch {
      toast.error(t("claim.copyError"));
    }
  };
  return (
    <section>
      <h3 className="text-[1.0625rem] font-semibold">{t("claim.title", { name: first })}</h3>
      <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted">
        {t("claim.body", { name: first })}
        {booking.customerEmail ? ` ${t("claim.inEmail")}` : ""}
      </p>
      <p className="mt-3 select-all whitespace-pre-line rounded-xl bg-surface-2 p-4 text-[0.9375rem] leading-relaxed">{claim.message}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {sms && (
          <Button asChild variant="ink">
            <a href={sms}>
              <MessageSquare /> {t("claim.text", { name: first })}
            </a>
          </Button>
        )}
        {canShare && (
          <Button variant={sms ? "secondary" : "ink"} onClick={() => navigator.share({ text: claim.message }).catch(() => {})}>
            <Send /> {t("claim.share")}
          </Button>
        )}
        <Button variant="secondary" onClick={copy}>
          {copied ? <Check /> : <Copy />} <SwapText>{copied ? t("claim.copied") : t("claim.copy")}</SwapText>
        </Button>
      </div>
    </section>
  );
}
