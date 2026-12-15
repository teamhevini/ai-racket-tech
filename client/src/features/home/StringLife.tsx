import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowUpRight } from "lucide-react";
import { Draw } from "@/components/Draw";
import { useRacket } from "@/hooks/use-bag";
import { currentLocale } from "@/i18n";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
const month = (ms: number) => new Intl.DateTimeFormat(currentLocale() === "en" ? undefined : currentLocale(), { month: "short" }).format(new Date(ms));

export interface StringSet {
  /** When this set went in. */
  from: number;
  /** Days until the next restring. */
  days: number;
}

/** Days each finished set of strings lasted, oldest first. The set in the racket now isn't finished, so it isn't counted. */
export function finishedSets(strungAt: string[]): StringSet[] {
  const at = strungAt.map((s) => +new Date(s)).sort((a, b) => a - b);
  return at
    .slice(1)
    .map((t, i) => ({ from: at[i], days: Math.round((t - at[i]) / DAY) }))
    .filter((s) => s.days > 0);
}

/** "How long your strings lasted": the last four finished sets of one racket. */
export function StringLife({ racketId, className }: { racketId: number | null; className?: string }) {
  const { t } = useTranslation("home");
  const q = useRacket(racketId ?? NaN);
  const sets = finishedSets((q.data?.history ?? []).map((h) => h.strungAt)).slice(-4);
  const waiting = racketId === null || q.isLoading;
  return (
    <Link
      href={racketId ? `/bag/${racketId}` : "/bag"}
      className={cn("flex min-h-[11.5rem] flex-col rounded-3xl bg-sun p-4 pb-3 text-ball-ink transition-transform duration-150 ease-ios active:scale-[0.985] lg:p-5", className)}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="font-medium lg:text-lg">{t("life.title")}</span>
        <Draw>
          <ArrowUpRight className="size-5" />
        </Draw>
      </span>
      {waiting ? <span className="flex-1" /> : sets.length ? <Bars sets={sets} /> : <span className="mt-auto max-w-[17rem] pb-1 text-[0.9375rem] text-sun-muted">{t("life.empty")}</span>}
    </Link>
  );
}

/** Each bar has its own pattern so they can be told apart without color; the latest one is solid. */
export function Bars({ sets }: { sets: StringSet[] }) {
  const { t } = useTranslation("home");
  const max = Math.max(...sets.map((s) => s.days));
  // Full class names, so Tailwind keeps them.
  const patterns = ["bar-waves", "bar-dots", "bar-grid"];
  return (
    <span
      role="img"
      aria-label={t("life.aria", { list: sets.map((s) => `${month(s.from)} ${s.days}`).join(", ") })}
      className="mt-3 grid flex-1 grid-cols-4 items-end gap-2"
    >
      {sets.map((s, i) => {
        const last = i === sets.length - 1;
        return (
          <span key={s.from} aria-hidden className="flex flex-col justify-end">
            <span className="pl-0.5 text-lg leading-snug tabular">{s.days}</span>
            <span className={cn("origin-bottom animate-in fade-in-0 slide-in-from-bottom-2 rounded-xl duration-500", last ? "bg-ball-ink" : patterns[i % 3])} style={{ height: `${Math.max(1.25, (s.days / max) * 4.75)}rem` }} />
            <span className="pl-0.5 pt-1 text-xs">{month(s.from)}</span>
          </span>
        );
      })}
    </span>
  );
}
