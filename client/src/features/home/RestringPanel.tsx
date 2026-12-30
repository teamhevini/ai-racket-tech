import * as React from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { PopNumber, SwapText } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { DotRing, WaitDots } from "@/components/DotRing";
import { LiveRacket } from "@/components/LiveRacket";
import { SolutionOneStill } from "@/components/solution-one/SolutionOne";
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
    <section aria-label={t("next.aria")} aria-busy={loading || undefined} className={cn("flex flex-col rounded-3xl bg-surface p-4 lg:p-5", className)}>
      {loading ? (
        <div className="h-11 rounded-full bg-surface-2" />
      ) : rackets.length > 1 ? (
        <div className="flex gap-0.5 rounded-full bg-surface-2 p-[3px]">
          <div role="group" aria-label={t("next.choose")} className="grid min-w-0 flex-1 auto-cols-fr grid-flow-col gap-0.5">
            {shown.map((x) => {
              const on = x.id === r?.id;
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onSelect(x.id)}
                  className="relative h-11 min-w-0 rounded-full px-2 text-[0.9375rem] font-medium transition-transform active:scale-[0.97] aria-[pressed=false]:text-muted"
                >
                  {on && <motion.span layoutId="racket-pill" className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_4px_rgb(0_0_0/0.14)] dark:bg-ink/20" transition={{ duration: 0.3, ease: [0.32, 0.72, 0, 1] }} />}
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
        <p className="truncate px-1 pt-1 text-lg font-semibold">{r?.nickname}</p>
      )}

      <div className="flex flex-1 items-center justify-between gap-3 px-1 pb-5 pt-6 lg:px-6 lg:py-8">
        <div className="min-w-0" aria-live="polite">
          <p className="text-[0.9375rem] text-muted">{label}</p>
          <div className="display relative flex min-h-[6.25rem] items-center lg:min-h-[10rem]">
            {loading ? (
              <WaitDots />
            ) : (
              <span
                key={`${r?.id}-${days}`}
                className={cn(word ? "text-[2.5rem] leading-none lg:text-7xl" : "-ml-1 text-[6.75rem] leading-[0.9] tracking-[-0.055em] lg:text-[11rem]", days !== null && days < 0 && "text-mark")}
              >
                {word ? <SwapText>{word}</SwapText> : <PopNumber value={Math.abs(days!)} />}
              </span>
            )}
          </div>
          {!word && <p className="text-[1.0625rem] font-semibold">{loading ? " " : t("next.days", { count: Math.abs(days!) })}</p>}
          <p className="text-[0.9375rem] text-muted">{note}</p>
        </div>
        <DotRing days={days} loading={loading} className="w-[9.75rem] shrink-0 max-[359px]:w-[7.5rem] lg:w-[19rem]" dot={7}>
          {r ? (
            <LiveRacket key={r.id} brand={r.brand} model={r.model} headSize={r.headSize} pattern={r.stringPattern} className="h-[84%] w-[72%]" />
          ) : (
            <span className="relative h-[84%] w-[72%]">
              <span className="absolute inset-0 flex items-center justify-center">
                <SolutionOneStill className="h-[88%]" />
              </span>
            </span>
          )}
        </DotRing>
      </div>

      <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-2">
        {loading || !r ? (
          <>
            <span className="h-[3.125rem] rounded-full bg-surface-2" />
            <span className="h-[3.125rem] rounded-full bg-surface-2" />
          </>
        ) : never ? (
          <>
            <Button className="h-[3.125rem]" onClick={() => onLog(r)}>
              {t("next.logFirst")}
            </Button>
            <Button asChild variant="secondary" className="h-[3.125rem] px-2">
              <Link href={`/bag/${r.id}`}>{t("next.open")}</Link>
            </Button>
          </>
        ) : (
          <>
            <BookRestringButton variant="primary" className="h-[3.125rem]" prefill={{ savedRacketId: r.id, source: "reminder" }}>
              {t("next.book")}
            </BookRestringButton>
            <Button variant="secondary" className="h-[3.125rem] px-2" onClick={() => onLog(r)}>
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
    <section className={cn("relative flex flex-col justify-between overflow-hidden rounded-3xl bg-surface p-5 sm:p-8", className)}>
      <SolutionOneStill className="pointer-events-none absolute -right-6 -top-4 h-[15.5rem] rotate-[24deg] sm:right-8 sm:h-[26rem]" />
      <div className="relative max-w-[12rem] sm:max-w-sm">
        <h2 className="display text-[2rem] leading-[1.06] sm:text-6xl">{t("start.title")}</h2>
        <p className="mt-3 text-[1.0625rem] leading-snug text-muted sm:text-lg">{t("start.body")}</p>
      </div>
      <Button size="lg" className="relative mt-20 w-full sm:w-auto sm:self-start sm:px-10" onClick={onAdd}>
        {t("start.add")}
      </Button>
    </section>
  );
}
