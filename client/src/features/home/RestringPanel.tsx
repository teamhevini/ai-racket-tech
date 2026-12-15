import * as React from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { DotRing, WaitDots } from "@/components/DotRing";
import { LiveRacket } from "@/components/LiveRacket";
import { RacketDrawing } from "@/components/RacketDrawing";
import { BookRestringButton } from "@/features/market/BookRestring";
import { currentLocale } from "@/i18n";
import type { BagRacket } from "@/lib/types";
import { cn } from "@/lib/utils";

const longDate = (iso: string) => new Intl.DateTimeFormat(currentLocale() === "en" ? undefined : currentLocale(), { month: "long", day: "numeric" }).format(new Date(iso));

/** How many rackets get their own tab; the rest are one tap away in the bag. */
const TABS = 3;

/**
 * Home's biggest card: when the next set of strings is due. While the bag loads it shows the
 * same card with the ring filling up, so nothing jumps when the number arrives.
 */
export function RestringPanel({
  rackets,
  selected,
  onSelect,
  onLog,
  loading,
  className,
}: {
  rackets: BagRacket[];
  selected: BagRacket | null;
  onSelect: (id: number) => void;
  onLog: (r: BagRacket) => void;
  loading?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("home");
  const r = selected;
  const rem = r?.reminder;
  const days = rem?.daysLeft ?? null;
  const never = !!r && (rem!.status === "never" || days === null);
  const word = never ? t("next.tellUs") : days === 0 ? t("next.today") : null;
  const label = loading ? t("next.label") : never ? t("next.labelNever") : days! < 0 ? t("next.labelLate") : t("next.label");
  const note = loading || !r ? " " : never ? t("next.noteNever") : rem?.dueAt ? t(days! < 0 ? "next.wasDue" : "next.due", { date: longDate(rem.dueAt) }) : " ";
  const shown = rackets.slice(0, TABS);

  return (
    <section aria-label={t("next.aria")} aria-busy={loading || undefined} className={cn("flex flex-col rounded-3xl bg-ball p-2 pb-2.5 text-ball-ink lg:p-3.5", className)}>
      {loading ? (
        <div className="h-[3.125rem] rounded-full bg-ball-deep" />
      ) : rackets.length > 1 ? (
        <div className="flex gap-0.5 rounded-full bg-ball-deep p-[3px]">
          <div role="group" aria-label={t("next.choose")} className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-0.5">
            {shown.map((x) => {
              const on = x.id === r?.id;
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onSelect(x.id)}
                  className="relative h-11 min-w-0 rounded-full px-2 text-[0.9375rem] font-medium transition-transform active:scale-[0.97]"
                >
                  {on && <motion.span layoutId="racket-pill" className="absolute inset-0 rounded-full bg-ball-light" transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }} />}
                  <span className="relative block truncate">{x.nickname}</span>
                </button>
              );
            })}
          </div>
          {rackets.length > TABS && (
            <Link href="/bag" aria-label={t("next.more", { count: rackets.length - TABS })} className="grid h-11 min-w-11 place-items-center rounded-full px-3 text-[0.9375rem] font-medium">
              +{rackets.length - TABS}
            </Link>
          )}
        </div>
      ) : (
        <p className="truncate px-3 pt-3 text-lg font-medium">{r?.nickname}</p>
      )}

      <div className="flex flex-1 items-center justify-between gap-3 px-3 py-4 lg:px-8 lg:py-8">
        <div className="min-w-0" aria-live="polite">
          <p className="text-[0.9375rem] text-ball-muted">{label}</p>
          <div className="display relative flex min-h-[6rem] items-center lg:min-h-[9.5rem]">
            {loading ? (
              <WaitDots />
            ) : (
              <motion.span
                key={`${r?.id}-${days}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
                className={cn(word ? "text-[2.75rem] leading-none lg:text-7xl" : "text-[7rem] leading-[0.86] tracking-[-0.04em] lg:text-[11rem]")}
              >
                {word ?? Math.abs(days!)}
              </motion.span>
            )}
          </div>
          {!word && <p className="text-[1.0625rem] font-medium">{loading ? " " : t("next.days", { count: Math.abs(days!) })}</p>}
          <p className="text-[0.9375rem] text-ball-muted">{note}</p>
        </div>
        <DotRing days={days} loading={loading} className="w-[9.75rem] shrink-0 max-[359px]:w-[7.5rem] lg:w-[19rem]" dot={7}>
          {r ? (
            <LiveRacket key={r.id} brand={r.brand} model={r.model} headSize={r.headSize} pattern={r.stringPattern} className="h-[84%] w-[72%]" />
          ) : (
            <span className="grid h-[84%] w-[72%] place-items-center">
              <RacketDrawing className="h-[82%]" />
            </span>
          )}
        </DotRing>
      </div>

      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-2">
        {loading || !r ? (
          <>
            <span className="h-[3.125rem] rounded-full bg-ball-ink/90" />
            <span className="h-[3.125rem] rounded-full border border-ball-ink" />
          </>
        ) : never ? (
          <>
            <Button variant="slab" className="h-[3.125rem]" onClick={() => onLog(r)}>
              {t("next.logFirst")}
            </Button>
            <Button asChild variant="onlime" className="h-[3.125rem] px-2">
              <Link href={`/bag/${r.id}`}>{t("next.open")}</Link>
            </Button>
          </>
        ) : (
          <>
            <BookRestringButton variant="slab" className="h-[3.125rem]" prefill={{ savedRacketId: r.id, source: "reminder" }}>
              {t("next.book")}
            </BookRestringButton>
            <Button variant="onlime" className="h-[3.125rem] px-2" onClick={() => onLog(r)}>
              {t("next.did")}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

/** The same big spot for someone with no rackets yet. */
export function StartPanel({ onAdd, className }: { onAdd: () => void; className?: string }) {
  const { t } = useTranslation("home");
  return (
    <section className={cn("relative flex flex-col justify-between overflow-hidden rounded-3xl bg-ball p-5 text-ball-ink sm:p-8", className)}>
      <RacketDrawing className="pointer-events-none absolute -right-10 -top-3 h-[22rem] rotate-[24deg] sm:right-8 sm:h-[26rem]" />
      <div className="relative max-w-[12rem] sm:max-w-sm">
        <h2 className="display text-[2.5rem] leading-[1.02] sm:text-6xl">{t("start.title")}</h2>
        <p className="mt-3 text-[0.9375rem] text-ball-muted sm:text-lg">{t("start.body")}</p>
      </div>
      <Button variant="slab" size="lg" className="relative mt-20 w-full sm:w-auto sm:self-start sm:px-10" onClick={onAdd}>
        {t("start.add")}
      </Button>
    </section>
  );
}
