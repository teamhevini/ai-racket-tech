import * as React from "react";
import { useLocation, Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Briefcase, Check, HelpCircle, Search } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/surface";
import { ClearInput, Field, Input, UnitInput } from "@/components/ui/field";
import { DotRing } from "@/components/DotRing";
import { RacketDrawing } from "@/components/RacketDrawing";
import { ShimmerText } from "@/components/motion";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { useBag } from "@/hooks/use-bag";
import { useDebounce } from "@/hooks/use-debounce";
import type { CatalogRacket, RecommendationRunResponse, BagRacket } from "@/lib/types";
import type { OnboardingInputs } from "@shared/schema";
import { cn } from "@/lib/utils";
import { useTranslation, Trans } from "react-i18next";

type Playstyle = NonNullable<OnboardingInputs["playstyle"]>;
type Swing = NonNullable<OnboardingInputs["swingSpeed"]>;
type Injury = NonNullable<OnboardingInputs["injuryRisk"]>;
type Freq = NonNullable<OnboardingInputs["frequency"]>;
type Experience = NonNullable<OnboardingInputs["experience"]>;
type Spin = NonNullable<OnboardingInputs["spin"]>;
type Feel = NonNullable<OnboardingInputs["feel"]>;
type StringType = NonNullable<OnboardingInputs["preferredType"]>;

// Option values go to the API unchanged; only the labels (looked up by `k`) are translated.
const LEVELS = [
  { v: "beginner", k: "beginner" },
  { v: "intermediate", k: "intermediate" },
  { v: "advanced", k: "advanced" },
  { v: "professional", k: "professional" },
];
const EXPERIENCE: Array<{ v: Experience; k: string }> = [
  { v: "<2", k: "under2" },
  { v: "2-5", k: "y2to5" },
  { v: "5-10", k: "y5to10" },
  { v: "10+", k: "y10plus" },
];
const SPINS: Array<{ v: Spin; k: string }> = [
  { v: "flat", k: "flat" },
  { v: "moderate", k: "moderate" },
  { v: "heavy", k: "heavy" },
  { v: "extreme", k: "extreme" },
];
const FEELS: Array<{ v: Feel; k: string }> = [
  { v: "crisp", k: "crisp" },
  { v: "muted", k: "muted" },
  { v: "lively", k: "lively" },
  { v: "unsure", k: "unsure" },
];
const STRING_TYPES: Array<{ v: StringType; k: string }> = [
  { v: "poly", k: "poly" },
  { v: "hybrid", k: "hybrid" },
  { v: "multi", k: "multi" },
  { v: "gut", k: "gut" },
  { v: "unsure", k: "unsure" },
];
const PLAYSTYLES: Array<{ v: Playstyle; k: string }> = [
  { v: "baseliner", k: "baseliner" },
  { v: "aggressive", k: "aggressive" },
  { v: "all-court", k: "allCourt" },
  { v: "serve&volley", k: "serveVolley" },
  { v: "defensive", k: "defensive" },
];
// The English goal names are what the API receives.
const GOALS = ["Power", "Control", "Spin", "Comfort", "Durability", "Touch"];
const SWINGS: Array<{ v: Swing; k: string }> = [
  { v: "slow", k: "slow" },
  { v: "medium", k: "medium" },
  { v: "fast", k: "fast" },
];
const INJURIES: Array<{ v: Injury; k: string }> = [
  { v: "none", k: "none" },
  { v: "elbow", k: "elbow" },
  { v: "shoulder", k: "shoulder" },
  { v: "wrist", k: "wrist" },
];
const FREQS: Array<{ v: Freq; k: string }> = [
  { v: "1-2", k: "h1to2" },
  { v: "3-4", k: "h3to4" },
  { v: "5+", k: "h5plus" },
];

type StepId = "racket" | "level" | "experience" | "playstyle" | "spin" | "goals" | "feel" | "swing" | "injury" | "frequency" | "history";
const STEPS: Array<{ id: StepId; sub?: boolean }> = [
  { id: "racket", sub: true },
  { id: "level" },
  { id: "experience", sub: true },
  { id: "playstyle" },
  { id: "spin", sub: true },
  { id: "goals", sub: true },
  { id: "feel" },
  { id: "swing" },
  { id: "injury", sub: true },
  { id: "frequency" },
  { id: "history", sub: true },
];

interface State {
  racketId: number | null;
  racketLabel: string;
  savedRacketId: number | null;
  unknownRacket: boolean;
  level: string;
  experience?: Experience;
  playstyle?: Playstyle;
  spin?: Spin;
  feel?: Feel;
  preferredType?: StringType;
  goals: string[];
  swingSpeed?: Swing;
  injuryRisk?: Injury;
  frequency?: Freq;
  stringHistory: string;
  tensionHistory: string;
}

function initialState(): State {
  const p = new URLSearchParams(window.location.search);
  const racketId = Number(p.get("racketId")) || null;
  return {
    racketId,
    racketLabel: p.get("racketName") ?? "",
    savedRacketId: Number(p.get("racket")) || null,
    unknownRacket: false,
    level: "",
    goals: [],
    stringHistory: "",
    tensionHistory: "",
  };
}

/** Find the catalog racket that matches a bag racket, so its specs feed the AI. */
async function matchCatalog(r: BagRacket): Promise<CatalogRacket | null> {
  if (!r.model) return null;
  try {
    const hits = await api<CatalogRacket[]>("GET", `/api/rackets/search?q=${encodeURIComponent(`${r.brand ?? ""} ${r.model}`.trim())}`);
    return hits.find((h) => h.model.toLowerCase() === r.model!.toLowerCase()) ?? hits[0] ?? null;
  } catch {
    return null;
  }
}

export default function Setup() {
  const { t } = useTranslation("setup");
  const [, navigate] = useLocation();
  const { signedIn } = useMe();
  const bag = useBag(signedIn);
  const [state, setState] = React.useState<State>(initialState);
  const [step, setStep] = React.useState(0);
  const [dir, setDir] = React.useState(1);
  const [error, setError] = React.useState<string | null>(null);

  // Preselect a catalog racket from ?racketId=<id> (Rackets page, v1 /onboarding links).
  React.useEffect(() => {
    const id = state.racketId;
    if (!id || state.savedRacketId) return;
    let cancelled = false;
    api<CatalogRacket>("GET", `/api/rackets/${id}`)
      .then((r) => {
        if (!cancelled) setState((s) => (s.racketId === id ? { ...s, racketLabel: `${r.brand} ${r.model}` } : s));
      })
      .catch(() => {
        // Unknown id: drop it so the player picks again instead of sending a dead reference.
        if (!cancelled) setState((s) => (s.racketId === id ? { ...s, racketId: null, racketLabel: "" } : s));
      });
    return () => {
      cancelled = true;
    };
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Preselect a bag racket from ?racket=<id>
  React.useEffect(() => {
    if (!state.savedRacketId || !bag.data) return;
    const r = bag.data.rackets.find((x) => x.id === state.savedRacketId);
    if (r && !state.racketLabel) chooseBagRacket(r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bag.data]);

  async function chooseBagRacket(r: BagRacket) {
    setState((s) => ({ ...s, savedRacketId: r.id, racketLabel: r.nickname, unknownRacket: false, racketId: null }));
    const hit = await matchCatalog(r);
    if (hit) setState((s) => (s.savedRacketId === r.id ? { ...s, racketId: hit.id } : s));
  }

  const submit = useMutation({
    mutationFn: () => {
      const body: OnboardingInputs = {
        racketId: state.racketId,
        savedRacketId: state.savedRacketId,
        level: state.level || undefined,
        experience: state.experience,
        playstyle: state.playstyle,
        spin: state.spin,
        feel: state.feel,
        preferredType: state.preferredType,
        goals: state.goals.length ? state.goals : undefined,
        swingSpeed: state.swingSpeed,
        injuryRisk: state.injuryRisk ?? "none",
        frequency: state.frequency,
        stringHistory: state.stringHistory.trim() || undefined,
        tensionHistory: state.tensionHistory.trim() ? `${state.tensionHistory.trim()} lbs` : undefined,
      };
      return api<RecommendationRunResponse>("POST", "/api/recommend", body);
    },
    onSuccess: (data) => navigate(`/recommendation/${data.runId}`),
    onError: (e) =>
      setError(
        e instanceof ApiError && e.status === 429
          ? t("errors.rate")
          : e instanceof Error
            ? e.message
            : t("errors.generic"),
      ),
  });

  const current = STEPS[step];
  const last = step === STEPS.length - 1;

  const canContinue = (() => {
    switch (current.id) {
      case "racket":
        return !!state.racketId || !!state.savedRacketId || state.unknownRacket;
      case "level":
        return !!state.level;
      case "experience":
        return !!state.experience;
      case "playstyle":
        return !!state.playstyle;
      case "spin":
        return !!state.spin;
      case "feel":
        return !!state.feel;
      case "goals":
        return state.goals.length > 0;
      case "swing":
        return !!state.swingSpeed;
      case "injury":
        return !!state.injuryRisk;
      case "frequency":
        return !!state.frequency;
      default:
        return true;
    }
  })();

  function go(delta: number) {
    setError(null);
    if (delta > 0 && last) {
      submit.mutate();
      return;
    }
    setDir(delta);
    setStep((s) => Math.min(STEPS.length - 1, Math.max(0, s + delta)));
  }

  // Single-choice steps advance on tap — one thumb, no extra "next" press.
  // A double tap must not skip the next question: only advance from the step that was tapped.
  const advanceTimer = React.useRef<number | null>(null);
  React.useEffect(() => () => {
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
  }, []);
  function pickAndAdvance(patch: Partial<State>) {
    setState((s) => ({ ...s, ...patch }));
    const from = step;
    if (advanceTimer.current) window.clearTimeout(advanceTimer.current);
    advanceTimer.current = window.setTimeout(() => {
      advanceTimer.current = null;
      setDir(1);
      setStep((s) => (s === from ? Math.min(STEPS.length - 1, s + 1) : s));
    }, 180);
  }

  if (submit.isPending) return <Thinking label={state.racketLabel} />;

  return (
    <Page narrow className="flex min-h-[calc(100dvh-4rem)] flex-col pt-2 sm:pt-8">
      <div className="mb-7">
        <div className="mb-2.5 flex items-center justify-between text-sm text-muted">
          <span>{t("progress.eyebrow")}</span>
          <span className="tabular">{t("progress.of", { n: step + 1, total: STEPS.length })}</span>
        </div>
        <div className="flex gap-1" role="progressbar" aria-label={t("progress.eyebrow")} aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          {STEPS.map((s, i) => (
            <span key={s.id} className="h-1 flex-1 overflow-hidden rounded-full bg-line">
              <span className={cn("block h-full origin-left rounded-full bg-ink transition-transform duration-500 ease-ios", i > step && "scale-x-0")} />
            </span>
          ))}
        </div>
      </div>

      <div className="relative flex-1">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.section
            key={current.id}
            custom={dir}
            initial={{ opacity: 0, x: dir * 32 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: dir * -32 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            aria-labelledby="step-title"
          >
            <h1 id="step-title" className="display text-[2.125rem] leading-[1.1] sm:text-5xl">
              {t(`steps.${current.id}.title`)}
            </h1>
            {current.sub && <p className="mt-2 text-[1.0625rem] leading-snug text-muted">{t(`steps.${current.id}.sub`)}</p>}
            <div className="mt-8">
              <StepBody
                id={current.id}
                state={state}
                setState={setState}
                pickAndAdvance={pickAndAdvance}
                bagRackets={signedIn ? bag.data?.rackets ?? [] : []}
                chooseBagRacket={chooseBagRacket}
                signedIn={signedIn}
              />
            </div>
          </motion.section>
        </AnimatePresence>
      </div>

      {error && (
        <p role="alert" className="reveal mt-6 text-[0.9375rem] leading-snug text-danger">
          {error}
        </p>
      )}

      {/* Sticky, thumb-height controls (sit above the mobile tab bar) */}
      <div className="sticky bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 mt-8 md:bottom-6">
        <div className="flex items-center gap-3 rounded-full bg-bg/80 p-1.5 backdrop-blur-xl">
          <Button variant="secondary" size="icon" onClick={() => go(-1)} disabled={step === 0} aria-label={t("progress.prev")}>
            <ArrowLeft />
          </Button>
          <Button className="flex-1" size="lg" onClick={() => go(1)} disabled={!canContinue}>
            {last ? t("progress.build") : t("progress.nextIs", { step: t(`short.${STEPS[step + 1].id}`) })}
          </Button>
        </div>
      </div>
    </Page>
  );
}

function StepBody({
  id,
  state,
  setState,
  pickAndAdvance,
  bagRackets,
  chooseBagRacket,
  signedIn,
}: {
  id: StepId;
  state: State;
  setState: React.Dispatch<React.SetStateAction<State>>;
  pickAndAdvance: (p: Partial<State>) => void;
  bagRackets: BagRacket[];
  chooseBagRacket: (r: BagRacket) => void;
  signedIn: boolean;
}) {
  const { t } = useTranslation("setup");
  switch (id) {
    case "racket":
      return <RacketStep state={state} setState={setState} bagRackets={bagRackets} chooseBagRacket={chooseBagRacket} signedIn={signedIn} />;
    case "level":
      return (
        <OptionList
          options={LEVELS.map((l) => ({ value: l.v, label: t(`level.${l.k}.label`), hint: t(`level.${l.k}.hint`) }))}
          value={state.level}
          onPick={(v) => pickAndAdvance({ level: v })}
        />
      );
    case "experience":
      return (
        <OptionList
          options={EXPERIENCE.map((e) => ({ value: e.v, label: t(`experience.${e.k}`) }))}
          value={state.experience}
          onPick={(v) => pickAndAdvance({ experience: v as Experience })}
        />
      );
    case "spin":
      return (
        <OptionList
          options={SPINS.map((x) => ({ value: x.v, label: t(`spin.${x.k}.label`), hint: t(`spin.${x.k}.hint`) }))}
          value={state.spin}
          onPick={(v) => pickAndAdvance({ spin: v as Spin })}
        />
      );
    case "feel":
      return (
        <OptionList
          options={FEELS.map((f) => ({ value: f.v, label: t(`feel.${f.k}.label`), hint: t(`feel.${f.k}.hint`) }))}
          value={state.feel}
          onPick={(v) => pickAndAdvance({ feel: v as Feel })}
        />
      );
    case "playstyle":
      return (
        <OptionList
          options={PLAYSTYLES.map((p) => ({ value: p.v, label: t(`playstyle.${p.k}.label`), hint: t(`playstyle.${p.k}.hint`) }))}
          value={state.playstyle}
          onPick={(v) => pickAndAdvance({ playstyle: v as Playstyle })}
        />
      );
    case "goals":
      return (
        <div className="flex flex-wrap gap-2.5">
          {GOALS.map((g) => {
            const on = state.goals.includes(g);
            const full = !on && state.goals.length >= 3;
            return (
              <Chip
                key={g}
                selected={on}
                disabled={full}
                className={cn("px-5 py-3 text-base", full && "text-faint")}
                onClick={() =>
                  setState((s) => ({ ...s, goals: on ? s.goals.filter((x) => x !== g) : [...s.goals, g].slice(0, 3) }))
                }
              >
                {on && <DrawnCheck className="-ml-1 mr-1 inline size-4" />}
                {t(`goal.${g}`)}
              </Chip>
            );
          })}
        </div>
      );
    case "swing":
      return (
        <OptionList
          options={SWINGS.map((s) => ({ value: s.v, label: t(`swing.${s.k}.label`), hint: t(`swing.${s.k}.hint`) }))}
          value={state.swingSpeed}
          onPick={(v) => pickAndAdvance({ swingSpeed: v as Swing })}
        />
      );
    case "injury":
      return (
        <OptionList
          options={INJURIES.map((i) => ({ value: i.v, label: t(`injury.${i.k}`) }))}
          value={state.injuryRisk}
          onPick={(v) => pickAndAdvance({ injuryRisk: v as Injury })}
        />
      );
    case "frequency":
      return (
        <OptionList
          options={FREQS.map((f) => ({ value: f.v, label: t(`freq.${f.k}`) }))}
          value={state.frequency}
          onPick={(v) => pickAndAdvance({ frequency: v as Freq })}
        />
      );
    case "history":
      return (
        <div className="space-y-6 [&_input]:bg-surface">
          <div>
            <p className="mb-2.5 text-sm font-medium">{t("history.typeLabel")}</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("history.typeLabel")}>
              {STRING_TYPES.map((st) => {
                const on = state.preferredType === st.v;
                return (
                  <Chip
                    key={st.v}
                    selected={on}
                    className="px-4 py-2.5"
                    onClick={() => setState((s) => ({ ...s, preferredType: on ? undefined : st.v }))}
                  >
                    {t(`stringType.${st.k}`)}
                  </Chip>
                );
              })}
            </div>
          </div>
          <Field label={t("history.currentString")} optional>
            <Input
              value={state.stringHistory}
              onChange={(e) => setState((s) => ({ ...s, stringHistory: e.target.value }))}
              placeholder={t("history.stringPlaceholder")}
              maxLength={300}
            />
          </Field>
          <Field label={t("history.currentTension")} optional>
            <UnitInput
              unit={t("history.unit")}
              value={state.tensionHistory}
              onChange={(e) => setState((s) => ({ ...s, tensionHistory: e.target.value.replace(/[^\d./]/g, "") }))}
              placeholder="52"
              maxLength={20}
            />
          </Field>
        </div>
      );
  }
}

function OptionList({
  options,
  value,
  onPick,
}: {
  options: Array<{ value: string; label: string; hint?: string }>;
  value?: string;
  onPick: (v: string) => void;
}) {
  return (
    <div className="grid gap-3" role="radiogroup">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            className={cn(
              "flex min-h-[4.25rem] items-center justify-between gap-4 rounded-3xl px-5 py-3.5 text-left transition-[transform,background-color] duration-150 ease-ios active:scale-[0.985]",
              on ? "bg-ink text-bg" : "bg-surface hover:bg-surface-2",
            )}
          >
            <span>
              <span className="block text-[1.0625rem] font-medium leading-snug">{o.label}</span>
              {o.hint && <span className={cn("block text-[0.9375rem] leading-snug", on ? "text-bg/75" : "text-muted")}>{o.hint}</span>}
            </span>
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full transition-opacity",
                on ? "bg-bg text-ink" : "opacity-0",
              )}
            >
              {on && <DrawnCheck className="size-3.5" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A check that draws itself when an answer is picked. */
function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden className={cn("shrink-0", className)}>
      <path d="m2.5 8.5 3.6 3.6L13.5 4.3" pathLength={1} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="draw-line" style={{ animationDuration: "0.22s" }} />
    </svg>
  );
}

function RacketStep({
  state,
  setState,
  bagRackets,
  chooseBagRacket,
  signedIn,
}: {
  state: State;
  setState: React.Dispatch<React.SetStateAction<State>>;
  bagRackets: BagRacket[];
  chooseBagRacket: (r: BagRacket) => void;
  signedIn: boolean;
}) {
  const { t } = useTranslation("setup");
  const [query, setQuery] = React.useState("");
  const debounced = useDebounce(query, 250);
  const search = useQuery<CatalogRacket[]>({
    queryKey: [`/api/rackets/search?q=${encodeURIComponent(debounced)}`],
    enabled: debounced.trim().length >= 2,
  });

  const selectedLabel = state.unknownRacket ? null : state.racketLabel;

  return (
    <div className="space-y-6">
      {bagRackets.length > 0 && (
        <div>
          <p className="eyebrow mb-3">{t("racket.fromBag")}</p>
          <div className="flex flex-wrap gap-2.5 pb-1">
            {bagRackets.map((r) => {
              const on = state.savedRacketId === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => chooseBagRacket(r)}
                  aria-pressed={on}
                  className={cn(
                    "flex min-w-[10rem] shrink-0 flex-col items-start rounded-3xl p-4 text-left transition-all duration-200 ease-spring active:scale-[0.98]",
                    on ? "bg-ink text-bg" : "bg-surface hover:bg-surface-2",
                  )}
                >
                  <Briefcase className={cn("mb-3 size-5", on ? "text-bg" : "text-muted")} />
                  <span className="text-[1.0625rem] font-semibold leading-snug">{r.nickname}</span>
                  <span className={cn("text-sm", on ? "text-bg/75" : "text-muted")}>
                    {[r.brand, r.model].filter(Boolean).join(" ") || t("racket.custom")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        {bagRackets.length > 0 && <p className="eyebrow mb-3">{t("racket.orSearch")}</p>}
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-muted" strokeWidth={1.75} aria-hidden />
          <ClearInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery("")}
            placeholder={t("racket.placeholder")}
            className="h-14 rounded-2xl bg-surface pl-12"
            aria-label={t("racket.searchLabel")}
            autoFocus={bagRackets.length === 0}
          />
        </div>
        {debounced.trim().length >= 2 && (
          <div className="grow-down mt-2 overflow-hidden rounded-3xl bg-surface">
            {search.isLoading && <p className="px-5 py-4 text-[0.9375rem] text-muted">{t("racket.searching")}</p>}
            {!search.isLoading && (search.data?.length ?? 0) === 0 && (
              <p className="px-5 py-4 text-[0.9375rem] leading-snug text-muted">{t("racket.noMatch")}</p>
            )}
            <ul className="max-h-80 divide-y divide-line overflow-y-auto">
              {search.data?.map((r) => {
                const on = state.racketId === r.id && !state.savedRacketId;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setState((s) => ({ ...s, racketId: r.id, racketLabel: `${r.brand} ${r.model}`, savedRacketId: null, unknownRacket: false }));
                        setQuery("");
                      }}
                      className={"flex min-h-[3.75rem] w-full items-center justify-between gap-3 px-5 py-2.5 text-left -outline-offset-2 hover:bg-surface-2/60"}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[1.0625rem] font-medium leading-snug">
                          {r.brand} {r.model}
                        </span>
                        <span className="block truncate text-sm text-muted tabular">
                          {[r.headSize && `${r.headSize} in²`, r.stringPattern, r.stiffnessRa && `RA ${r.stiffnessRa}`].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      {on && <Check className="size-5 shrink-0" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {selectedLabel && (
        <div className="reveal flex items-center gap-2.5 text-[1.0625rem]">
          <Check className="size-5 shrink-0" strokeWidth={1.75} />
          <span className="min-w-0">
            <Trans t={t} i18nKey="racket.stringing" values={{ name: selectedLabel }} components={{ b: <strong className="font-semibold" /> }} />
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={() => setState((s) => ({ ...s, unknownRacket: true, racketId: null, savedRacketId: null, racketLabel: "" }))}
        aria-pressed={state.unknownRacket}
        className={cn(
          "flex w-full items-center gap-3 rounded-3xl px-5 py-4 text-left transition-colors",
          state.unknownRacket ? "bg-ink text-bg" : "bg-surface hover:bg-surface-2",
        )}
      >
        <HelpCircle className="size-5 shrink-0" strokeWidth={1.75} />
        <span>
          <span className="block text-[1.0625rem] font-medium">{t("racket.unknown")}</span>
          <span className={cn("text-[0.9375rem]", state.unknownRacket ? "text-bg/75" : "text-muted")}>{t("racket.unknownHint")}</span>
        </span>
      </button>

      {!signedIn && (
        <p className="text-[0.9375rem] leading-snug text-muted">
          <Trans t={t} i18nKey="racket.create" components={{ link: <Link href="/signup" className="font-medium text-ink underline underline-offset-4" /> }} />
        </p>
      )}
    </div>
  );
}

function Thinking({ label }: { label: string }) {
  const { t } = useTranslation("setup");
  const lines = t("thinking.lines", { returnObjects: true }) as unknown as string[];
  const [i, setI] = React.useState(0);
  React.useEffect(() => {
    const timer = setInterval(() => setI((x) => (x + 1) % lines.length), 1800);
    return () => clearInterval(timer);
  }, [lines.length]);
  return (
    <Page narrow className="grid min-h-[70dvh] place-items-center text-center">
      <div aria-live="polite" aria-busy="true">
        <DotRing days={null} loading dot={6} className="mx-auto mb-10 w-48">
          <RacketDrawing className="h-[68%]" />
        </DotRing>
        <p className="mb-1 text-[1.0625rem] text-muted">{t("thinking.eyebrow")}</p>
        <h1 className="display text-[2.125rem] leading-[1.1]">{label ? t("thinking.dialling", { label }) : t("thinking.building")}</h1>
        <AnimatePresence mode="wait">
          <motion.p
            key={i}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="mt-4 text-[1.0625rem]"
          >
            <ShimmerText>{lines[i]}</ShimmerText>
          </motion.p>
        </AnimatePresence>
      </div>
    </Page>
  );
}
