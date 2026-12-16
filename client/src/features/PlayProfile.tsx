import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Columns3, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/surface";
import type { CatalogRacket } from "@/lib/types";
import type { Coverage, RacketProfile } from "@shared/racket-profile";
import { cn } from "@/lib/utils";

const COVERAGE: Record<Coverage, { label: string }> = {
  full: { label: "Full play profile" },
  partial: { label: "Partial play profile" },
  limited: { label: "Little outside data yet" },
};

/**
 * "How it plays" on a racket's page: the same scores as the compare tool, for one frame, with the way in to
 * compare it. One series, so no legend; a dashed bar is a score estimated from specs.
 */
export function PlayProfile({ racket }: { racket: CatalogRacket }) {
  const q = useQuery<{ racket: CatalogRacket; profile: RacketProfile }>({ queryKey: [`/api/racket-profiles/${racket.id}`], staleTime: 10 * 60_000 });
  const p = q.data?.profile;
  if (!p) return null;
  const c = COVERAGE[p.coverage];
  return (
    <section aria-labelledby="plays" className="mt-12">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="plays" className="display text-[1.375rem] leading-tight">
          How it plays
        </h2>
        <span className="text-[0.9375rem] text-muted">{c.label}</span>
      </div>
      <Card className="p-5">
        <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {p.scores.map((s) => (
            <li key={s.key}>
              <div className="flex items-baseline justify-between text-[0.9375rem]">
                <span>{s.label}</span>
                <span className="font-semibold tabular">
                  {s.score.toFixed(1)}
                  {s.confidence === "estimate" && <span className="ml-1 text-2xs font-normal text-faint">est.</span>}
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div
                  className={cn("h-full rounded-full", s.confidence === "estimate" ? "border border-dashed border-muted bg-transparent" : "bg-ink")}
                  style={{ width: `${((s.score - 1) / 9) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
        <dl className="mt-6 space-y-4 border-t border-line pt-5">
          {(
            [
              ["Contact", p.plays.contact],
              ["Feedback and vibration", p.plays.feedback],
            ] as const
          ).map(([label, line]) => (
            <div key={label}>
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="mt-0.5 text-[0.9375rem] leading-normal">
                {line.text}{" "}
                {line.estimated ? (
                  <span className="text-xs text-faint">(estimated from specs)</span>
                ) : (
                  <Link href={`/rackets/compare?ids=${racket.id}`} className="text-xs text-muted underline underline-offset-2 hover:text-ink">
                    ({line.sources.length} source{line.sources.length === 1 ? "" : "s"})
                  </Link>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {p.coverage === "limited" && (
          <p className="mt-4 flex gap-2 text-xs leading-relaxed text-muted">
            <Info className="mt-px size-3.5 shrink-0" /> Little independent player data exists for this frame yet, so these scores lean on its specs.
          </p>
        )}
        <p className="mt-4 text-xs text-muted">
          {p.playSources > 0 ? `From ${p.playSources} player review${p.playSources === 1 ? "" : "s"} and ${p.specs.measuredBy ? "measured" : "listed"} specs. ` : "From listed specs. "}
          <Link href={`/rackets/compare?ids=${racket.id}`} className="underline underline-offset-2 hover:text-ink">
            See every source
          </Link>
          .
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="ink">
            <Link href={`/rackets/compare?ids=${[racket.id, ...p.similar.slice(0, 1).map((s) => s.racketId)].join(",")}`}>
              <Columns3 /> {p.similar[0] ? `Compare with the ${p.similar[0].model}` : "Compare it"}
            </Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href={`/rackets/compare?ids=${racket.id}`}>
              Compare with another racket <ArrowRight />
            </Link>
          </Button>
        </div>
      </Card>
    </section>
  );
}
