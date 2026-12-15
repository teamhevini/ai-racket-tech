import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { statusText } from "@/components/FreshnessRing";
import { DotRing } from "@/components/DotRing";
import { RacketDrawing } from "@/components/RacketDrawing";
import { Button } from "@/components/ui/button";
import { BookRestringButton } from "@/features/market/BookRestring";
import { racketName, setupLabel, tensionLabel } from "@/lib/format";
import type { BagRacket } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One racket in the bag: what's in it, days left, and the next thing to do. The most urgent one is lime. */
export function RacketCard({ racket: r, lead, onLog, className }: { racket: BagRacket; lead?: boolean; onLog: (r: BagRacket) => void; className?: string }) {
  const { t } = useTranslation("bag");
  const job = r.latestJob;
  const setup = job ? setupLabel(job.mains, job.crosses) : null;
  const tension = job ? tensionLabel(job.tensionMains, job.tensionCrosses) : null;
  const days = r.reminderEnabled ? r.reminder.daysLeft : null;
  const due = r.reminderEnabled && (r.reminder.status === "overdue" || r.reminder.status === "due-soon");
  const soft = lead ? "text-ball-muted" : "text-muted";
  return (
    <article className={cn("relative isolate flex min-h-[11rem] flex-col justify-between overflow-hidden rounded-3xl p-4 transition-transform duration-150 ease-ios has-[a:active]:scale-[0.99] lg:p-5", lead ? "bg-ball text-ball-ink" : "bg-surface", className)}>
      <RacketDrawing className={cn("pointer-events-none absolute -top-3 right-[7.5rem] -z-10 h-[12.5rem] rotate-[18deg] sm:right-[8.5rem]", !lead && "text-ink/75")} accent={lead ? undefined : "rgb(var(--sun))"} strings={0} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 max-w-[52%]">
          <h2 className="truncate text-xl font-medium leading-tight">
            {/* The whole card opens the racket; the buttons below sit above this link. */}
            <Link href={`/bag/${r.id}`} className="after:absolute after:inset-0">
              {r.nickname}
            </Link>
          </h2>
          {racketName(r) && <p className={cn("truncate text-sm", soft)}>{racketName(r)}</p>}
          {setup && <p className={cn("line-clamp-2 text-sm", soft)}>{setup}</p>}
          {tension && <p className={cn("text-sm tabular", soft)}>{tension}</p>}
        </div>
        <div className="w-[4.75rem] shrink-0 text-center">
          <DotRing days={days} tone={lead ? "lime" : "card"} dot={3.5} className="w-full">
            <span className="text-[1.375rem] font-medium tabular">{days === null ? "–" : Math.abs(days)}</span>
          </DotRing>
          <p className={cn("mt-1 text-xs leading-tight", soft)}>
            <span aria-hidden>{!r.reminderEnabled ? t("card.remindersOff") : days === null ? t("card.noDate") : t(days < 0 ? "card.late" : "card.left", { count: Math.abs(days) })}</span>
            <span className="sr-only">{r.reminderEnabled ? statusText(r.reminder) : t("card.remindersOff")}</span>
          </p>
        </div>
      </div>
      <div className="relative z-10 mt-3 flex flex-wrap gap-2 self-start">
        {due && (
          <BookRestringButton variant={lead ? "slab" : "ball"} className="px-4" prefill={{ savedRacketId: r.id, source: "reminder" }}>
            {t("card.book")}
          </BookRestringButton>
        )}
        <Button variant={lead ? (due ? "onlime" : "slab") : "secondary"} className={cn("px-4", lead && due && "bg-ball")} onClick={() => onLog(r)}>
          {t("card.log")}
        </Button>
      </div>
    </article>
  );
}
