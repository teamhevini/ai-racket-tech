import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trans, useTranslation } from "react-i18next";
import { ChevronDown, Search } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { ClearInput, Field, Input, Select, Switch, Textarea, UnitInput } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/surface";
import { ApiError } from "@/lib/api";
import { useBag, useSaveRacket } from "@/hooks/use-bag";
import { useMe } from "@/hooks/use-me";
import { useDebounce } from "@/hooks/use-debounce";
import { currentLocale } from "@/i18n";
import type { BagRacket, CatalogRacket } from "@/lib/types";
import { isGdpr } from "@shared/countries";
import { reminderIsDue, restringIntervalDays, type RoughRestring } from "@shared/reminders";
import { Link } from "wouter";
import { ROUGH_CHIPS } from "@/features/rough-restring";
import { UpgradeCard } from "@/components/UpgradeCard";
import { Shake } from "@/components/motion";
import { cn } from "@/lib/utils";

type Values = {
  nickname: string;
  brand: string;
  model: string;
  headSize: string;
  stringPattern: string;
  weight: string;
  hoursPerWeek: string;
  restringIntervalDays: string;
  reminderEnabled: boolean;
  notes: string;
};

const empty: Values = {
  nickname: "",
  brand: "",
  model: "",
  headSize: "",
  stringPattern: "",
  weight: "",
  hoursPerWeek: "3",
  restringIntervalDays: "",
  reminderEnabled: true,
  notes: "",
};

/** "February 14", for the date we'll email them. */
const longDate = (d: string | Date) => new Intl.DateTimeFormat(currentLocale() === "en" ? undefined : currentLocale(), { month: "long", day: "numeric" }).format(new Date(d));

const HOURS = [
  { v: "1.5", key: "racketForm.hours1" },
  { v: "3", key: "racketForm.hours2" },
  { v: "6", key: "racketForm.hours3" },
  { v: "10", key: "racketForm.hours4" },
];

function fromCatalog(v: Values, r: CatalogRacket): Values {
  return {
    ...v,
    brand: r.brand,
    model: r.model,
    headSize: r.headSize ? String(r.headSize) : "",
    stringPattern: r.stringPattern ?? "",
    weight: r.weightUnstrung ? String(r.weightUnstrung) : "",
    nickname: v.nickname || r.model.replace(/\s+(v\d+|\d{4}).*$/i, ""),
  };
}

/** Add a racket to the bag (optionally picked from the catalog) or edit one. */
export function RacketForm({
  open,
  onOpenChange,
  racket,
  initial,
  initialName,
  hours,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  racket?: BagRacket | null;
  /** Prefill a new racket, e.g. from the catalog. */
  initial?: CatalogRacket | null;
  /** A racket that isn't in the catalog, by the name the player typed. */
  initialName?: string | null;
  /** Hours a week, when they already told us in the setup questions, so we don't ask twice. */
  hours?: string | null;
  onSaved?: (r: BagRacket) => void;
}) {
  const { t } = useTranslation("bag");
  const [values, setValues] = React.useState<Values>(empty);
  const [query, setQuery] = React.useState("");
  const [error, setError] = React.useState<ApiError | Error | null>(null);
  const [customInterval, setCustomInterval] = React.useState(false);
  const debounced = useDebounce(query, 250);
  const save = useSaveRacket();
  const { me, signedIn } = useMe();
  const bag = useBag(signedIn).data;
  const optOut = bag?.emailOptOut ?? null;
  // Unsubscribing from everything can only be undone in Account, so the switch is locked here.
  const unsubscribed = !racket && optOut === "all";
  const [strung, setStrung] = React.useState<RoughRestring | "unsure" | null>(null);
  // "Not sure" is what someone who never restrung it says. The strings are then about as old as the racket.
  const [got, setGot] = React.useState<RoughRestring | null>(null);
  const lastRestrung = strung === "unsure" ? got : strung;
  /** The racket is chosen, so it shows as one line. "Change" brings the search back. */
  const [picked, setPicked] = React.useState(false);
  const [details, setDetails] = React.useState(false);
  const [askStrung, setAskStrung] = React.useState(false);
  const strungRef = React.useRef<HTMLDivElement>(null);
  const emailRef = React.useRef<HTMLDivElement>(null);
  // The switch starts on. In the UK and EU, and for anyone who turned these emails off before, it starts
  // off unless their emails are on already: there, only a switch the player turned on counts as a yes.
  const [emailMe, setEmailMe] = React.useState<boolean | null>(null);
  const emailOn = !unsubscribed && (emailMe ?? (bag?.emailReminders || (!isGdpr(me.country) && optOut === null)));
  // Only a "no" they tapped pauses this racket. Left alone, the countdown in the app still runs.
  const racketOn = emailOn || emailMe === null;

  const search = useQuery<CatalogRacket[]>({
    queryKey: [`/api/rackets/search?q=${encodeURIComponent(debounced)}`],
    enabled: open && !racket && debounced.trim().length >= 2,
  });

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setQuery("");
    setStrung(null);
    setGot(null);
    setPicked(!racket && !!(initial || initialName));
    setDetails(false);
    setAskStrung(false);
    setEmailMe(null);
    if (racket) {
      setValues({
        nickname: racket.nickname,
        brand: racket.brand ?? "",
        model: racket.model ?? "",
        headSize: racket.headSize ?? "",
        stringPattern: racket.stringPattern ?? "",
        weight: racket.weight ?? "",
        hoursPerWeek: racket.hoursPerWeek != null ? String(racket.hoursPerWeek) : "",
        restringIntervalDays: racket.restringIntervalDays != null ? String(racket.restringIntervalDays) : "",
        reminderEnabled: racket.reminderEnabled,
        notes: racket.notes ?? "",
      });
      setCustomInterval(racket.restringIntervalDays != null);
    } else {
      const blank = { ...empty, hoursPerWeek: hours ?? empty.hoursPerWeek };
      setValues(initial ? fromCatalog(blank, initial) : initialName ? { ...blank, model: initialName, nickname: initialName.slice(0, 60) } : blank);
      setCustomInterval(false);
    }
  }, [open, racket, initial, initialName, hours]);

  // Answering brings the email switch above the pinned button, so it's seen before saving.
  function answerStrung(v: RoughRestring | "unsure") {
    setStrung(v);
    // After the follow-up question has been drawn.
    requestAnimationFrame(() => emailRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }

  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  function pick(r: CatalogRacket) {
    setValues((v) => fromCatalog({ ...v, nickname: "" }, r));
    setPicked(true);
    setQuery("");
  }
  const typed = query.trim();
  const useTyped = () => {
    setValues((v) => ({ ...v, brand: "", model: typed.slice(0, 80), nickname: typed.slice(0, 60) }));
    setPicked(true);
    setQuery("");
  };

  const autoDays = restringIntervalDays({
    hoursPerWeek: Number(values.hoursPerWeek) || null,
    mains: racket?.latestJob?.mains,
    crosses: racket?.latestJob?.crosses,
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // Asked before the first save, so nobody misses the email switch under the pinned button.
    if (!racket && !strung) {
      setAskStrung(true);
      strungRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      strungRef.current?.querySelector("button")?.focus({ preventScroll: true });
      return;
    }
    try {
      const saved = await save.mutateAsync({
        id: racket?.id,
        data: {
          ...values,
          // A name typed in the search box counts, also when "Use it" wasn't tapped.
          model: values.model.trim() || (racket ? "" : typed.slice(0, 80)),
          nickname: values.nickname.trim() || values.model.trim().slice(0, 60) || typed.slice(0, 60) || t("racketForm.myRacket"),
          hoursPerWeek: values.hoursPerWeek || null,
          restringIntervalDays: customInterval ? values.restringIntervalDays || null : null,
          ...(racket
            ? {}
            : {
                lastRestrung,
                emailReminders: emailOn,
                reminderEnabled: racketOn,
              }),
        },
      });
      toast.success(
        racket
          ? t("racketForm.updated")
          : unsubscribed
            ? t("racketForm.added", { name: saved.nickname })
            : !emailOn
              ? t("racketForm.savedOff")
              : !saved.reminder.dueAt
                ? t("racketForm.savedUnsure")
                : reminderIsDue(saved.reminder)
                  ? t("racketForm.savedDue")
                  : t("racketForm.savedOn", { date: longDate(saved.reminder.dueAt) }),
      );
      onSaved?.(saved);
      onOpenChange(false);
    } catch (err) {
      setError(err as Error);
    }
  }

  const fieldError = (f: string) => (error instanceof ApiError && error.field === f ? error.message : null);
  const results = search.data ?? [];

  const specs = (
    <>
      <Field label={t("racketForm.nickname")} hint={t("racketForm.nicknameHint")} error={fieldError("nickname")}>
        <Input value={values.nickname} onChange={set("nickname")} placeholder={t("racketForm.nicknamePh")} required={!!racket} maxLength={60} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t("racketForm.brand")} optional>
          <Input value={values.brand} onChange={set("brand")} placeholder="Wilson" />
        </Field>
        <Field label={t("racketForm.model")} optional>
          <Input value={values.model} onChange={set("model")} placeholder="Blade 98 v9" />
        </Field>
        <Field label={t("racketForm.headSize")} optional>
          <UnitInput unit="in²" value={values.headSize} onChange={set("headSize")} placeholder="98" />
        </Field>
        <Field label={t("racketForm.pattern")} optional>
          <Input value={values.stringPattern} onChange={set("stringPattern")} placeholder="16x19" />
        </Field>
      </div>
    </>
  );
  const hoursField = (
    <div>
      <p className="mb-2 text-sm font-medium">{t("racketForm.hoursQ")}</p>
      <div className="flex flex-wrap gap-2">
        {HOURS.map((h) => (
          <Chip key={h.v} selected={values.hoursPerWeek === h.v} onClick={() => setValues((s) => ({ ...s, hoursPerWeek: h.v }))}>
            {t(h.key)}
          </Chip>
        ))}
      </div>
    </div>
  );
  const interval = (
    <>
      <div className="flex items-center justify-between gap-3 text-[0.9375rem] leading-snug">
        <span className="text-muted">
          {customInterval ? t("racketForm.ownSchedule") : (
            <Trans t={t} i18nKey="racketForm.suggested" values={{ days: autoDays }} components={{ b: <strong className="font-semibold text-ink" /> }} />
          )}
        </span>
        <Button type="button" variant="link" className="min-h-11 shrink-0 text-[0.9375rem] underline" onClick={() => setCustomInterval((c) => !c)}>
          {customInterval ? t("racketForm.useSuggestion") : t("racketForm.setOwn")}
        </Button>
      </div>
      {customInterval && (
        <Field label={t("racketForm.every")} error={fieldError("restringIntervalDays")}>
          <Select value={values.restringIntervalDays || ""} onChange={set("restringIntervalDays")} required>
            <option value="" disabled>
              {t("racketForm.choose")}
            </option>
            {[7, 14, 21, 28, 42, 56, 84, 120, 180].map((d) => (
              <option key={d} value={d}>
                {d % 7 === 0 ? t("racketForm.weeks", { count: d / 7 }) : t("racketForm.days", { count: d })}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </>
  );
  const notes = (
    <Field label={t("racketForm.notes")} optional>
      <Textarea value={values.notes} onChange={set("notes")} rows={2} placeholder={t("racketForm.notesPh")} />
    </Field>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={racket ? t("racketForm.editTitle") : t("racketForm.addTitle")}
      description={racket || picked ? undefined : t("racketForm.addDesc")}
      footer={
        <Button form="racket-form" type="submit" className="w-full" size="lg" loading={save.isPending}>
          {racket ? t("racketForm.saveChanges") : t("racketForm.addToBag")}
        </Button>
      }
    >
      <Shake when={error}>
        <form id="racket-form" onSubmit={submit} className="space-y-5">
          {picked && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 py-2 pl-4 pr-2">
              <span className="min-w-0">
                <span className="block truncate text-[1.0625rem] font-semibold leading-snug">{[values.brand, values.model].filter(Boolean).join(" ")}</span>
                {values.headSize && <span className="block truncate text-sm text-muted tabular">{[`${values.headSize} in²`, values.stringPattern].filter(Boolean).join(" · ")}</span>}
              </span>
              <Button type="button" variant="ghost" className="shrink-0 px-3" onClick={() => {
                  setPicked(false);
                  setValues((v) => ({ ...empty, hoursPerWeek: v.hoursPerWeek, notes: v.notes }));
                }}>
                {t("racketForm.change")}
              </Button>
            </div>
          )}

          {!racket && !picked && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-muted" strokeWidth={1.75} aria-hidden />
              <ClearInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onClear={() => setQuery("")}
                placeholder={t("racketForm.searchPlaceholder")}
                className="pl-12"
                aria-label={t("racketForm.searchLabel")}
              />
              {query.trim().length >= 2 && (
                <div className="grow-down absolute inset-x-0 top-full z-20 mt-2 max-h-72 divide-y divide-line overflow-y-auto rounded-2xl bg-surface shadow-lift ring-1 ring-line">
                  {search.isLoading && <p className="px-4 py-3.5 text-[0.9375rem] text-muted">{t("racketForm.searching")}</p>}
                  {!search.isLoading && results.length === 0 && (
                    <div className="px-4 py-3.5 text-[0.9375rem] text-muted">
                      <p>{t("racketForm.noMatch")}</p>
                      <Button type="button" variant="ink" className="mt-3 max-w-full" onClick={useTyped}>
                        <span className="truncate">{t("racketForm.useTyped", { name: typed })}</span>
                      </Button>
                    </div>
                  )}
                  {results.map((r) => (
                    <button
                      type="button"
                      key={r.id}
                      onClick={() => pick(r)}
                      className="flex min-h-[3.5rem] w-full items-center justify-between gap-3 px-4 py-2 text-left -outline-offset-2 hover:bg-surface-2/60"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[1.0625rem] font-medium leading-snug">
                          {r.brand} {r.model}
                        </span>
                        <span className="block truncate text-sm text-muted tabular">
                          {[r.headSize && `${r.headSize} in²`, r.stringPattern, r.weightUnstrung && `${r.weightUnstrung} g`]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {racket && specs}

          <fieldset className={cn("space-y-5", racket ? "border-y border-line py-5" : "[&>legend+*]:!mt-0")}>
            <legend className="sr-only">{t("racketForm.reminders")}</legend>
            {racket ? (
              <Switch
                checked={values.reminderEnabled}
                onCheckedChange={(v) => setValues((s) => ({ ...s, reminderEnabled: v }))}
                label={t("racketForm.reminders")}
                description={t("racketForm.remindersDesc")}
              />
            ) : (
              <>
                <div ref={strungRef} role="group" aria-labelledby="last-strung">
                  <p id="last-strung" className="text-sm font-medium">
                    {t("rough.q")}
                  </p>
                  <p className={cn("mb-2 mt-0.5 text-sm", askStrung && !strung ? "text-danger" : "text-muted")} role={askStrung && !strung ? "alert" : undefined}>
                    {askStrung && !strung ? t("rough.pickOne") : t("rough.hint")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ROUGH_CHIPS.map((c) => (
                      <Chip key={c.v} selected={strung === c.v} onClick={() => answerStrung(c.v)}>
                        {t(c.key)}
                      </Chip>
                    ))}
                    <Chip selected={strung === "unsure"} onClick={() => answerStrung("unsure")}>
                      {t("rough.unsure")}
                    </Chip>
                  </div>
                  {strung === "unsure" && (
                    <div className="reveal mt-4" role="group" aria-labelledby="got-racket">
                      <p id="got-racket" className="text-sm font-medium">
                        {t("rough.gotQ")}
                      </p>
                      <p className="mb-2 mt-0.5 text-sm text-muted">{t("rough.gotHint")}</p>
                      <div className="flex flex-wrap gap-2">
                        {ROUGH_CHIPS.map((c) => (
                          <Chip key={c.v} selected={got === c.v} onClick={() => setGot(got === c.v ? null : c.v)}>
                            {t(c.key)}
                          </Chip>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div ref={emailRef} className="scroll-mb-4">
                  <Switch
                    checked={emailOn}
                    onCheckedChange={setEmailMe}
                    disabled={unsubscribed}
                    label={t("racketForm.emailMe")}
                    description={
                      unsubscribed ? (
                        <Trans
                          t={t}
                          i18nKey="racketForm.unsubscribed"
                          components={{ lnk: <Link href="/account?tab=notifications" className="font-medium text-ink underline underline-offset-2" /> }}
                        />
                      ) : (
                        t("racketForm.emailMeDesc")
                      )
                    }
                  />
                </div>
              </>
            )}
            {(racket || !hours) && (
              <div className={cn("space-y-3 transition-opacity", !(racket ? values.reminderEnabled : racketOn) && "pointer-events-none opacity-40")}>
                {hoursField}
                {racket && interval}
              </div>
            )}
          </fieldset>

          {racket ? (
            notes
          ) : (
            <div>
              <button type="button" onClick={() => setDetails((d) => !d)} aria-expanded={details} className="flex min-h-11 items-center gap-1.5 text-[0.9375rem] font-medium text-muted">
                {t("racketForm.more")} <ChevronDown className={cn("size-4 transition-transform", details && "rotate-180")} />
              </button>
              {details && (
                <div className="mt-3 space-y-5">
                  {specs}
                  {hours && hoursField}
                  {interval}
                  {notes}
                </div>
              )}
            </div>
          )}

          {error && (error instanceof ApiError && error.upgrade ? (
            <UpgradeCard compact title={t("racketForm.bagFull")} body={error.message} />
          ) : !(error instanceof ApiError && error.field) ? (
            <p className="text-[0.9375rem] leading-snug text-danger" role="alert">
              {error.message}
            </p>
          ) : null)}
        </form>
      </Shake>
    </Sheet>
  );
}
