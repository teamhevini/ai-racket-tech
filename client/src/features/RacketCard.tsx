import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { statusText } from "@/components/FreshnessRing";
import { DotRing } from "@/components/DotRing";
import { RacketDrawing } from "@/components/RacketDrawing";
import { isSolutionOne } from "@/components/solution-one/art";
import { SolutionOneStill } from "@/components/solution-one/SolutionOne";
import { PopNumber } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { BookRestringButton } from "@/features/market/BookRestring";
import { racketName, setupLabel, tensionLabel } from "@/lib/format";
import type { BagRacket } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One racket in the bag: what's in it, days left, and the next thing to do. The most urgent one carries the main button. */
export function RacketCard({ racket: r, lead, onLog, className }: { racket: BagRacket; lead?: boolean; onLog: (r: BagRacket) => void; className?: string }) {
  const { t } = useTranslation("bag");
  const job = r.latestJob;
  const setup = job ? setupLabel(job.mains, job.crosses) : null;
  const tension = job ? tensionLabel(job.tensionMains, job.tensionCrosses) : null;
  const days = r.reminderEnabled ? r.reminder.daysLeft : null;
  const due = r.reminderEnabled && (r.reminder.status === "overdue" || r.reminder.status === "due-soon");
  return (
    <article className={cn("lift relative isolate flex min-h-[11rem] flex-col justify-between overflow-hidden rounded-3xl bg-surface p-4 lg:p-5", className)}>
      {isSolutionOne(r) ? (
        <SolutionOneStill className="pointer-events-none absolute -top-3 right-[7.5rem] -z-10 h-[12.5rem] rotate-[18deg] sm:right-[8.5rem]" />
      ) : (
        <RacketDrawing className="pointer-events-none absolute -top-3 right-[7.5rem] -z-10 h-[12.5rem] rotate-[18deg] text-ink/10 sm:right-[8.5rem]" accent="rgb(var(--line))" strings={0} />
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 max-w-[52%]">
          <h2 className="truncate text-xl font-semibold leading-tight">
            {/* The whole card opens the racket; the buttons below sit above this link. */}
            <Link href={`/bag/${r.id}`} className="after:absolute after:inset-0">
              {r.nickname}
            </Link>
          </h2>
          {racketName(r) && <p className="truncate text-[0.9375rem] text-muted">{racketName(r)}</p>}
          {setup && <p className="line-clamp-2 text-[0.9375rem] text-muted">{setup}</p>}
          {tension && <p className="text-[0.9375rem] tabular text-muted">{tension}</p>}
        </div>
        <div className="w-[4.75rem] shrink-0 text-center">
          <DotRing days={days} dot={3.5} className="w-full">
            <span className={cn("text-2xl font-bold tracking-tight tabular", days !== null && days < 0 && "text-mark")}>{days === null ? "–" : <PopNumber value={Math.abs(days)} />}</span>
          </DotRing>
          <p className="mt-1 text-xs leading-tight text-muted">
            <span aria-hidden>{!r.reminderEnabled ? t("card.remindersOff") : days === null ? t("card.noDate") : t(days < 0 ? "card.late" : "card.left", { count: Math.abs(days) })}</span>
            <span className="sr-only">{r.reminderEnabled ? statusText(r.reminder) : t("card.remindersOff")}</span>
          </p>
        </div>
      </div>
      <div className="relative z-10 mt-3 flex flex-wrap gap-2 self-start">
        {due && (
          <BookRestringButton variant={lead ? "primary" : "ink"} className="px-4" prefill={{ savedRacketId: r.id, source: "reminder" }}>
            {t("card.book")}
          </BookRestringButton>
        )}
        <Button variant="secondary" className="px-4" onClick={() => onLog(r)}>
          {t("card.log")}
        </Button>
      </div>
    </article>
  );
}
