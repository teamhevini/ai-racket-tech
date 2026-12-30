import * as React from "react";
import { Link, useLocation, useParams } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Bell, Briefcase, Check, Info, MapPin, RotateCcw, Share2, Star } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { Rows } from "@/components/ui/rows";
import { Racket3D } from "@/components/Racket3D";
import { OpenArrow, PopNumber } from "@/components/motion";
import { Sheet } from "@/components/ui/sheet";
import { UpgradeCard } from "@/components/UpgradeCard";
import { ProOffer } from "@/features/ProOffer";
import { RacketForm } from "@/features/RacketForm";
import { JobForm, type JobPrefill } from "@/features/JobForm";
import { BookRestringButton } from "@/features/market/BookRestring";
import { WhereToBuy } from "@/features/market/Offers";
import { SponsoredSlot } from "@/features/market/SponsoredSlot";
import { useMe } from "@/hooks/use-me";
import { useBag } from "@/hooks/use-bag";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { kgOf, useFormat } from "@/lib/intl";
import type { BagRacket, BagResponse, CatalogRacket, RecommendationRunResponse } from "@/lib/types";
import type { RecommendationOutput } from "@shared/schema";
import { cn } from "@/lib/utils";
import { useTranslation, Trans } from "react-i18next";

type Setup = RecommendationOutput["setup"]["mains"];

const CONFIDENCE = ["high", "medium", "estimated"];

/** Their answer to "How much do you play each week?", as the racket form's own choices. */
const HOURS: Record<string, string> = { "1-2": "1.5", "3-4": "3", "5+": "6" };

/** First number in "52", "52 lbs", "52-54" or "50/52" — never glue the digits together. */
const numericTension = (t: string | undefined) => {
  const m = String(t ?? "").match(/\d+(\.\d+)?/);
  return m ? m[0] : "";
};

export default function RecommendationPage() {
  const { t } = useTranslation("setup");
  const { runId } = useParams<{ runId: string }>();
  const id = Number(runId);
  const { signedIn, ent } = useMe();
  const [, navigate] = useLocation();
  const q = useQuery<RecommendationRunResponse>({ queryKey: [`/api/recommendation-runs/${id}`], enabled: Number.isFinite(id) });
  const bag = useBag(signedIn);
  const [picking, setPicking] = React.useState(false);
  const [logFor, setLogFor] = React.useState<BagRacket | null>(null);
  const [shareGate, setShareGate] = React.useState(false);
  // Stable object so the open restring form isn't reset by background refetches.
  const prefill = React.useMemo(() => (q.data ? prefillFrom(q.data) : undefined), [q.data]);

  const [adding, setAdding] = React.useState(false);
  // "Run it again" sends the same answers. It used to open an empty form with all the questions in it.
  const rerun = useMutation({
    mutationFn: () => api<RecommendationRunResponse>("POST", "/api/recommend", q.data!.inputs),
    onSuccess: (r) => navigate(`/recommendation/${r.runId}`),
    onError: (e) => toast.error(e instanceof Error ? e.message : t("errors.generic")),
  });

  // Back from "Save it to my bag": the setup is in their account now, so offer to save the racket too.
  // If someone else made this setup (a shared link), it stays theirs, but the racket can still go in the bag.
  const saving = React.useRef(new URLSearchParams(window.location.search).get("save") === "1");
  React.useEffect(() => {
    if (!saving.current || !signedIn || !q.data || q.isFetching || !bag.data || bag.isFetching) return;
    saving.current = false;
    window.history.replaceState(null, "", window.location.pathname);
    if (q.data.isOwner) toast.success(t("rec.saved"), { description: t("rec.savedBody") });
    else toast(t("rec.notYours"), { description: t("rec.notYoursBody") });
    if (canAdd(q.data, bag.data)) setAdding(true);
  }, [signedIn, q.data, q.isFetching, bag.data, bag.isFetching, t]);

  if (q.isLoading) {
    return (
      <Page narrow>
        <Skeleton className="mb-4 h-5 w-32" />
        <Skeleton className="mb-8 h-14 w-3/4" />
        <Skeleton className="mb-4 h-56 w-full rounded-3xl" />
        <Skeleton className="h-32 w-full rounded-2xl" />
      </Page>
    );
  }

  if (q.isError || !q.data) {
    return (
      <Page narrow>
        <EmptyState
          icon={<Info />}
          title={t("rec.notFound.title")}
          body={t("rec.notFound.body")}
          action={
            <Button asChild>
              <Link href="/setup">{t("rec.notFound.cta")}</Link>
            </Button>
          }
        />
      </Page>
    );
  }

  const data = q.data;
  const rec = data.recommendation;
  const confKey = CONFIDENCE.includes(data.confidence) ? data.confidence : "estimated";
  const { mains, crosses } = rec.setup;
  const isHybrid = !!crosses && (crosses.stringFamily !== mains.stringFamily || crosses.exampleStrings[0] !== mains.exampleStrings[0]);

  const mine = signedIn ? inBag(data, bag.data?.rackets ?? []) : undefined;
  const offerSave = !signedIn || (!!bag.data && canAdd(data, bag.data));

  async function share() {
    if (!ent.share) {
      setShareGate(true);
      return;
    }
    const url = `${window.location.origin}/recommendation/${data.runId}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: t("rec.shareTitle"), url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success(t("rec.linkCopied"), { description: t("rec.linkCopiedBody") });
    } catch {
      /* share sheet dismissed */
    }
  }

  function startLog() {
    const rackets = bag.data?.rackets ?? [];
    const linked = rackets.find((r) => r.id === data.savedRacketId);
    if (linked) setLogFor(linked);
    else setPicking(true);
  }

  return (
    <Page narrow>
      <Button asChild variant="ghost" size="sm" className="-ml-3 mb-4 hidden md:inline-flex">
        <Link href={signedIn ? "/account?tab=history" : "/setup"}>
          <ArrowLeft /> {signedIn ? t("rec.mySetups") : t("rec.back")}
        </Link>
      </Button>

      <header className="mb-6 animate-fade-up">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-[0.9375rem] text-muted">
            <span className="font-medium text-ink">{t(`rec.confidence.${confKey}.label`)}</span>
            {data.createdAt && <span className="ml-2">{formatDate(data.createdAt)}</span>}
          </p>
          <Button variant="secondary" className="shrink-0 px-4" onClick={share}>
            <Share2 /> {t("rec.share")}
          </Button>
        </div>
        <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">
          {t("rec.title")}
          {data.racketLabel ? <span className="text-muted">{t("rec.titleFor", { racket: data.racketLabel })}</span> : null}
        </h1>
        <p className="mt-2 text-[1.0625rem] leading-snug text-muted">{t(`rec.confidence.${confKey}.body`)}</p>
      </header>

      {data.fallback && (
        <div className="mb-6 flex gap-3 rounded-3xl bg-surface px-5 py-4 text-[0.9375rem] leading-snug">
          <Info className="size-5 shrink-0" strokeWidth={1.75} />
          <p>
            <Trans t={t} i18nKey="rec.fallback" components={{ lnk: <button type="button" disabled={rerun.isPending} onClick={() => rerun.mutate()} className="relative font-semibold underline underline-offset-4 after:absolute after:-inset-3 disabled:opacity-50" /> }} />
            {rerun.isPending && <span role="status"> {t("rec.rerunning")}</span>}
          </p>
        </div>
      )}

      {/* The tension is the answer, so it comes first and is the biggest thing on the page */}
      <Card className={cn("mb-3 grid", isHybrid && "grid-cols-2 divide-x divide-line")}>
        <SetupPanel label={isHybrid ? t("rec.mains") : t("rec.fullBed")} setup={mains} />
        {isHybrid && <SetupPanel label={t("rec.crosses")} setup={crosses!} />}
      </Card>

      {/* The next step for a new player: keep this and be told when the strings are due. */}
      {offerSave && (
        <div className="mb-3">
          {signedIn ? (
            <Button size="lg" className="w-full" onClick={() => setAdding(true)}>
              <Bell /> {t("rec.saveRemind")}
            </Button>
          ) : (
            <Button size="lg" className="w-full" asChild>
              <Link href={`/signup?next=${encodeURIComponent(`/recommendation/${data.runId}?save=1`)}`}>
                <Bell /> {t("rec.saveRemind")}
              </Link>
            </Button>
          )}
          <p className="mt-2 text-balance px-1 text-center text-[0.9375rem] leading-snug text-muted">{t(signedIn ? "rec.saveNoteIn" : "rec.saveNote")}</p>
        </div>
      )}

      {/* Get it strung. The finder opens with the string and tension already filled in. */}
      <Card className="mb-3 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-[1.0625rem] font-semibold leading-snug">{t("rec.getStrung")}</p>
          <p className="text-[0.9375rem] leading-snug text-muted">{t("rec.getStrungBody")}</p>
        </div>
        <BookRestringButton
          variant="ink"
          className="shrink-0"
          prefill={{
            savedRacketId: data.isOwner ? data.savedRacketId : null,
            mains: prefill?.mains,
            crosses: prefill?.crosses,
            gauge: prefill?.gauge,
            tensionMains: prefill?.tensionMains ? Number(prefill.tensionMains) : null,
            tensionCrosses: prefill?.tensionCrosses ? Number(prefill.tensionCrosses) : null,
            recommendationRunId: data.isOwner ? data.runId : null,
          }}
        >
          <MapPin /> {t("rec.findStringer")}
        </BookRestringButton>
      </Card>

      {mine && (
        <Link href={`/bag/${mine.id}`} className="lift mb-3 flex items-center gap-3 rounded-3xl bg-surface p-5">
          <Check className="size-5 shrink-0" strokeWidth={1.75} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[1.0625rem] font-semibold leading-snug">{t("rec.inBag", { name: mine.nickname })}</span>
            {mine.reminder.dueAt && <span className="block text-[0.9375rem] leading-snug text-muted">{t("rec.nextRestring", { date: formatDate(mine.reminder.dueAt) })}</span>}
          </span>
          <OpenArrow className="shrink-0 text-muted" />
        </Link>
      )}
      {signedIn && (bag.data?.rackets.length ?? 0) > 0 && (
        <Button variant="secondary" size="lg" className="mb-3 w-full" onClick={startLog}>
          <Briefcase /> {t("rec.logToRacket")}
        </Button>
      )}

      {/* Your frame, in 3D, with the setup pinned to it */}
      <Racket3D
        compact
        className="mb-10 mt-6 h-[22rem] sm:h-[26rem]"
        // The player's own frame; a typed-in racket is matched by the brand in its name.
        racket={data.racket ?? { brand: null, model: data.racketLabel ?? null }}
        specs={{
          headSize: data.racket?.headSize ?? null,
          pattern: data.racket?.stringPattern ?? null,
          stiffness: data.racket?.stiffnessRa ?? null,
          weight: data.racket?.weightUnstrung ?? null,
          balance: data.racket?.balance ?? null,
          beam: data.racket?.beamWidth ?? null,
          tension: { mains: numericTension(mains.tension), crosses: crosses ? numericTension(crosses.tension) : null },
          stringName: mains.exampleStrings[0] ?? mains.stringFamily,
        }}
        fallback={<div className="mb-10 mt-6 h-[22rem] sm:h-[26rem]" />}
      />

      {rec.factors && rec.factors.length > 0 && (
        <section className="mb-12" aria-labelledby="why-title">
          <h2 id="why-title" className="display mb-3 text-[1.375rem] leading-tight">
            {t("rec.why")}
          </h2>
          <Rows>
            {rec.factors.map((f, i) => (
              <li key={i} className="px-5 py-3.5">
                <span className="block text-[1.0625rem] font-medium leading-snug">{f.factor}</span>
                <span className="block text-[0.9375rem] leading-snug text-muted">{f.effect}</span>
              </li>
            ))}
          </Rows>
        </section>
      )}

      <section className="mb-12">
        <h2 className="display mb-3 text-[1.375rem] leading-tight">{t("rec.note")}</h2>
        <p className="text-[1.0625rem] leading-relaxed">{rec.explanation}</p>
        {rec.confidenceReason && !data.fallback && <p className="mt-3 text-[0.9375rem] leading-normal text-muted">{rec.confidenceReason}</p>}
      </section>

      {rec.warnings.length > 0 && (
        <section className="mb-12 space-y-3" aria-label={t("rec.warnings")}>
          {rec.warnings.map((w, i) => (
            <div key={i} className="flex gap-3 rounded-3xl bg-surface px-5 py-4 text-[0.9375rem] leading-snug">
              <AlertTriangle className="size-5 shrink-0 text-clay" strokeWidth={1.75} />
              <span>{w}</span>
            </div>
          ))}
        </section>
      )}

      {rec.alternatives.length > 0 && (
        <section className="mb-12">
          <h2 className="display mb-3 text-[1.375rem] leading-tight">{t("rec.alsoTry")}</h2>
          <Rows>
            {rec.alternatives.map((alt, i) => (
              <li key={i} className="flex items-start justify-between gap-5 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-[1.0625rem] font-semibold leading-snug">{alt.stringFamily}</p>
                  <p className="text-[0.9375rem] leading-snug text-muted">{alt.exampleStrings.join(" · ")}</p>
                  {alt.why && <p className="mt-2 text-[0.9375rem] leading-snug">{alt.why}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="display text-[1.75rem] leading-none tabular">{alt.tension}</p>
                  <p className="mt-1 text-xs text-muted">{t("rec.lbsGauge", { gauge: alt.gauge })}</p>
                </div>
              </li>
            ))}
          </Rows>
          <p className="mt-3 px-1 text-[0.9375rem] leading-snug text-muted">{t("rec.alsoTryNote")}</p>
        </section>
      )}

      <ProOffer className="mb-12" />

      <WhereToBuy runId={data.runId} />

      {/* The one paid placement: after the pick and alternatives, never above or inside them. */}
      <SponsoredSlot runId={data.runId} />

      <div className="flex flex-wrap justify-center gap-x-2">
        <Button asChild variant="ghost">
          <Link href={`/feedback?run=${data.runId}`}>
            <Star /> {t("rec.rate")}
          </Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href="/setup">
            <RotateCcw /> {t("rec.newSetup")}
          </Link>
        </Button>
      </div>

      {/* Pick which racket to log to */}
      <Sheet open={picking} onOpenChange={setPicking} title={t("rec.whichRacket")} description={t("rec.whichRacketDesc")}>
        {bag.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : (bag.data?.rackets.length ?? 0) === 0 ? (
          <EmptyState
            title={t("rec.bagEmpty")}
            body={t("rec.bagEmptyBody")}
            action={
              <Button
                onClick={() => {
                  setPicking(false);
                  setAdding(true);
                }}
              >
                {t("rec.addRacket")}
              </Button>
            }
          />
        ) : (
          <ul className="-mx-5 divide-y divide-line sm:-mx-6">
            {bag.data!.rackets.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => {
                    setPicking(false);
                    setLogFor(r);
                  }}
                  className="flex min-h-16 w-full items-center justify-between gap-3 px-5 py-3 text-left -outline-offset-2 transition-colors hover:bg-surface-2/60 sm:px-6"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[1.0625rem] font-semibold leading-snug">{r.nickname}</span>
                    <span className="block truncate text-[0.9375rem] text-muted">{[r.brand, r.model].filter(Boolean).join(" ") || t("racket.custom")}</span>
                  </span>
                  <OpenArrow className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>

      {/* The racket they just asked about is already filled in. */}
      <RacketForm open={adding} onOpenChange={setAdding} initial={(data.racket as CatalogRacket | null | undefined) ?? null} initialName={data.racket ? null : data.racketLabel} hours={HOURS[String(data.inputs?.frequency)] ?? null} />

      {logFor && (
        <JobForm open={!!logFor} onOpenChange={(v) => !v && setLogFor(null)} racket={logFor} prefill={prefill} />
      )}

      <Sheet open={shareGate} onOpenChange={setShareGate} title={t("rec.shareSheet")}>
        <UpgradeCard title={t("rec.proTitle")} body={t("rec.proBody")} />
      </Sheet>
    </Page>
  );
}

type InBag = Pick<RecommendationRunResponse, "racket" | "racketLabel" | "savedRacketId">;

/** The racket this setup is for, when it's in the player's bag already. */
function inBag(data: InBag, rackets: BagRacket[]) {
  const model = data.racket?.model ?? data.racketLabel;
  return rackets.find((r) => r.id === data.savedRacketId) ?? (model ? rackets.find((r) => r.model === model) : undefined);
}

/** Offer to save the racket: it isn't in the bag and there is room. With no racket named, only an empty bag needs one. */
function canAdd(data: InBag, bag: BagResponse) {
  if (bag.limit !== null && bag.rackets.length >= bag.limit) return false;
  if (inBag(data, bag.rackets)) return false;
  return !!(data.racket || data.racketLabel) || bag.rackets.length === 0;
}

function prefillFrom(data: RecommendationRunResponse): JobPrefill {
  const { mains, crosses } = data.recommendation.setup;
  const isHybrid = !!crosses && (crosses.stringFamily !== mains.stringFamily || crosses.exampleStrings[0] !== mains.exampleStrings[0]);
  return {
    mains: mains.exampleStrings[0] ?? mains.stringFamily,
    crosses: isHybrid ? crosses!.exampleStrings[0] ?? crosses!.stringFamily : undefined,
    gauge: mains.gauge.split(/[ /]/)[0],
    tensionMains: numericTension(mains.tension),
    tensionCrosses: isHybrid ? numericTension(crosses!.tension) : undefined,
    recommendationRunId: data.isOwner ? data.runId : undefined,
  };
}

/** One half of the answer: the tension as large as it will go, then the string that goes with it. */
function SetupPanel({ label, setup }: { label: string; setup: Setup }) {
  const { t } = useTranslation("setup");
  // "52" gets the full size; a range such as "52-54" has to share the width.
  const long = String(setup.tension).length > 2;
  const { tensionUnit } = useFormat();
  const lbs = Number(setup.tension);
  return (
    <div className="min-w-0 p-5 sm:p-7">
      <p className="text-[0.9375rem] text-muted">{label}</p>
      <p className={cn("display -ml-0.5 flex min-h-[5rem] items-center tracking-[-0.055em]", long ? "text-[2.75rem] leading-none" : "text-[5.5rem] leading-[0.9]")}>
        <PopNumber value={setup.tension} />
      </p>
      <p className="text-[0.9375rem] text-muted">{t("rec.lbsTension")}
        {tensionUnit === "kg" && lbs > 0 && <span className="font-medium text-ink"> · {kgOf(lbs)} kg</span>}
      </p>
      <p className="mt-4 hyphens-auto break-words text-[1.0625rem] font-semibold leading-snug">{setup.stringFamily}</p>
      <p className="text-[0.9375rem] leading-snug text-muted">{setup.exampleStrings.join(" · ")}</p>
      <p className="mt-1 text-[0.9375rem] text-muted">
        <span className="tabular">{setup.gauge}</span> {t("rec.gauge")}
      </p>
    </div>
  );
}
