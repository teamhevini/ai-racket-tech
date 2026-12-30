import * as React from "react";
import { Link, Redirect } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ClipboardList, MapPin, MessageSquareText, Phone, RotateCcw, X } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/sheet";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import { formatShortDate, tensionLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Stars } from "@/features/market/bits";
import { ACTIVE_STATUSES, bookingQuery, cents, type BookingStatus, type PlayerBooking } from "@/features/market/types";
import { currentLocale } from "@/i18n";
import { Trans, useTranslation } from "react-i18next";

/** Labels live in market.json under steps.<status>. */
const STEPS: BookingStatus[] = ["requested", "accepted", "in_progress", "ready", "collected"];

// English keeps the browser's own date order (US or UK); other languages use their own.
const fmt = (d: string | null | undefined) =>
  d
    ? new Intl.DateTimeFormat(currentLocale() === "en" ? undefined : currentLocale(), { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(d))
    : "";
const lastAt = (b: PlayerBooking, status: BookingStatus) => [...b.statusLog].reverse().find((l) => l.status === status)?.at;

export default function Bookings() {
  const { signedIn, loading } = useMe();
  const { t } = useTranslation("market");
  const q = useQuery<PlayerBooking[]>({
    queryKey: ["/api/bookings"],
    enabled: signedIn,
    // Live while anything is still in the shop.
    refetchInterval: (query) => ((query.state.data ?? []).some((b) => ACTIVE_STATUSES.includes(b.status)) ? 30_000 : false),
    refetchIntervalInBackground: false,
  });

  if (!loading && !signedIn) return <Redirect to="/login?next=/bookings" />;

  const list = q.data ?? [];
  const active = list.filter((b) => ACTIVE_STATUSES.includes(b.status));
  const past = list.filter((b) => !ACTIVE_STATUSES.includes(b.status));

  return (
    <Page narrow>
      <PageHeader
        eyebrow={t("bookings.eyebrow")}
        title={<Trans t={t} i18nKey="bookings.title" components={{ em: <em /> }} />}
        description={t("bookings.sub")}
        action={
          list.length > 0 ? (
            <Button asChild variant="secondary">
              <Link href="/shops">{t("bookings.bookAnother")}</Link>
            </Button>
          ) : undefined
        }
      />

      {q.isLoading || loading ? (
        <div className="space-y-3">
          <Skeleton className="h-72 rounded-3xl" />
          <Skeleton className="h-40 rounded-3xl" />
        </div>
      ) : q.isError ? (
        <EmptyState title={t("bookings.loadError")} body={(q.error as Error).message} action={<Button onClick={() => q.refetch()}>{t("common.tryAgain")}</Button>} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={t("bookings.emptyTitle")}
          body={t("bookings.emptyBody")}
          action={
            <Button asChild size="lg">
              <Link href="/shops">{t("bookings.find")}</Link>
            </Button>
          }
        />
      ) : (
        <>
          {active.length > 0 && (
            <section aria-label={t("bookings.inProgress")} className="space-y-3">
              {active.map((b) => (
                <BookingCard key={b.id} booking={b} />
              ))}
            </section>
          )}
          {past.length > 0 && (
            <section aria-labelledby="past" className={cn(active.length > 0 && "mt-12")}>
              <h2 id="past" className="display mb-4 text-[1.375rem] leading-tight">
                {t("bookings.past")}
              </h2>
              <div className="space-y-3">
                {past.map((b) => (
                  <BookingCard key={b.id} booking={b} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </Page>
  );
}

function useBookingAction() {
  const qc = useQueryClient();
  const { t } = useTranslation("market");
  return useMutation({
    mutationFn: ({ id, action, body }: { id: number; action: "cancel" | "rate"; body?: unknown }) => api<PlayerBooking>("POST", `/api/bookings/${id}/${action}`, body),
    onSuccess: (b) => qc.setQueryData<PlayerBooking[]>(["/api/bookings"], (old) => old?.map((x) => (x.id === b.id ? { ...x, ...b } : x))),
    onError: (e) => toast.error(e instanceof Error ? e.message : t("common.somethingWrong")),
  });
}

function BookingCard({ booking: b }: { booking: PlayerBooking }) {
  const action = useBookingAction();
  const { t } = useTranslation("market");
  const [confirm, setConfirm] = React.useState(false);
  const live = ACTIVE_STATUSES.includes(b.status);
  const stopped = b.status === "cancelled" || b.status === "declined";
  const canCancel = b.status === "requested" || b.status === "accepted";
  const canRate = b.status === "ready" || b.status === "collected";
  const setup = [b.crosses && b.mains !== b.crosses ? `${b.mains} / ${b.crosses}` : b.mains, b.gauge].filter(Boolean).join(" · ");
  const again = `/shops/${b.shop.slug}?${bookingQuery({
    savedRacketId: b.savedRacketId,
    racketLabel: b.savedRacketId ? null : b.racketLabel,
    stringId: b.sampleProgramId ? null : b.stringId,
    mains: b.stringId && !b.sampleProgramId ? null : b.mains,
    crosses: b.crosses,
    gauge: b.gauge,
    tensionMains: b.tensionMains,
    tensionCrosses: b.tensionCrosses,
  })}`;

  async function rate(n: number) {
    await action.mutateAsync({ id: b.id, action: "rate", body: { rating: n } });
    toast.success(t("bookings.rated"));
  }

  return (
    <Card className="overflow-hidden">
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={cn("text-[0.9375rem]", live ? "font-semibold" : "text-muted")}>{t(`badge.${b.status}`)}</p>
            <h3 className="display mt-1 text-balance text-[1.375rem] leading-tight">{b.racketLabel}</h3>
            <p className="mt-1 text-[0.9375rem] text-muted">
              <Link href={`/shops/${b.shop.slug}`} className="font-medium text-ink hover:underline">
                {b.shop.name}
              </Link>
              {b.shop.city ? ` · ${b.shop.city}` : ""}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[1.0625rem] font-semibold leading-snug tabular">{b.sampleProgramId ? t("common.free") : cents(b.priceCents, b.shop.currency)}</p>
            {b.rush && <p className="text-sm text-muted">{t("common.rush")}</p>}
            {b.sampleProgramId && <p className="text-sm text-muted">{t("bookings.brandSample")}</p>}
          </div>
        </div>

        {(setup || b.tensionMains != null) && (
          <p className="mt-3 text-[0.9375rem]">
            {setup || t("bookings.stringAtDropOff")}
            {b.tensionMains != null && <span className="ml-2 font-semibold tabular">{tensionLabel(b.tensionMains, b.tensionCrosses)}</span>}
          </p>
        )}

        {live && (
          <p className="mt-1 text-[0.9375rem]">
            {b.status === "ready" ? t("bookings.readySince", { when: fmt(lastAt(b, "ready") ?? b.dueAt) }) : t("bookings.due", { when: fmt(b.dueAt) })}
            {b.status === "requested" && t("bookings.dropOff", { date: formatShortDate(b.dropOffAt) })}
          </p>
        )}

        {!stopped && <Timeline booking={b} />}
        {stopped && b.statusLog.at(-1)?.note && <p className="mt-3 text-sm text-muted">{b.statusLog.at(-1)!.note}</p>}

        {b.shopNotes && (
          <div className="mt-5 flex gap-3 border-t border-line pt-4">
            <MessageSquareText className="mt-0.5 size-4 shrink-0 text-muted" />
            <div>
              <p className="text-sm text-muted">{t("bookings.noteFromStringer")}</p>
              <p className="mt-0.5 whitespace-pre-line text-[0.9375rem] leading-normal">{b.shopNotes}</p>
            </div>
          </div>
        )}

        {canRate && (
          <div className="-mb-2 mt-5 flex flex-wrap items-center justify-between gap-x-2 border-t border-line pt-2">
            <span className="text-[0.9375rem] font-medium">{b.rating ? t("bookings.yourRating") : t("bookings.howPlaying")}</span>
            <Stars value={b.rating} onChange={rate} disabled={action.isPending} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3 sm:px-6">
        {b.shop.phone && live && (
          <Button asChild variant="secondary">
            <a href={`tel:${b.shop.phone.replace(/\s+/g, "")}`}>
              <Phone /> {t("bookings.callShop")}
            </a>
          </Button>
        )}
        {b.shop.address && live && (
          <Button asChild variant="ghost">
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.shop.name} ${b.shop.address}`)}`} target="_blank" rel="noopener noreferrer">
              <MapPin /> {t("common.directions")}
            </a>
          </Button>
        )}
        {!live && (
          <Button asChild variant="secondary">
            <Link href={again}>
              <RotateCcw /> {t("bookings.bookAgain")}
            </Link>
          </Button>
        )}
        {canCancel && (
          <Button variant="ghost" className="text-danger sm:ml-auto" onClick={() => setConfirm(true)}>
            <X /> {t("bookings.cancel")}
          </Button>
        )}
      </div>

      <ConfirmSheet
        open={confirm}
        onOpenChange={setConfirm}
        title={t("bookings.cancelTitle")}
        body={t("bookings.cancelBody", { shop: b.shop.name })}
        confirmLabel={t("bookings.cancelConfirm")}
        loading={action.isPending}
        onConfirm={async () => {
          await action.mutateAsync({ id: b.id, action: "cancel" }).catch(() => undefined);
          setConfirm(false);
        }}
      />
    </Card>
  );
}

/** Stops on a line, like a route on a station sign: done stops are filled, the current one is larger. */
function Timeline({ booking: b }: { booking: PlayerBooking }) {
  const { t } = useTranslation("market");
  const current = STEPS.indexOf(b.status);
  return (
    <ol className="-mx-2 mt-5 grid grid-cols-5" aria-label={t("bookings.progress")}>
      {STEPS.map((status, i) => {
        const done = i <= current;
        const now = i === current && status !== "collected";
        const at = lastAt(b, status);
        return (
          <li key={status} className="relative flex min-w-0 flex-col items-center text-center" aria-current={now ? "step" : undefined}>
            {i > 0 && <span aria-hidden className={cn("absolute right-1/2 top-4 h-[3px] w-full -translate-y-1/2", done ? "bg-ink" : "bg-line")} />}
            <span className="relative z-10 grid size-8 place-items-center">
              <span
                className={cn(
                  "grid place-items-center rounded-lg text-[0.8125rem] font-bold tabular",
                  now ? "size-8 bg-ink text-[0.9375rem] text-bg" : done ? "size-6 rounded-md bg-ink text-bg" : "size-6 rounded-md bg-line text-muted",
                )}
              >
                {done && !now ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : i + 1}
              </span>
            </span>
            <span className={cn("mt-1.5 px-0.5 text-[0.6875rem] leading-tight", now ? "font-semibold text-ink" : done ? "text-ink" : "text-muted")}>{t(`steps.${status}`)}</span>
            {at && done && <span className="mt-0.5 hidden text-2xs text-muted sm:block">{fmt(at)}</span>}
          </li>
        );
      })}
    </ol>
  );
}
