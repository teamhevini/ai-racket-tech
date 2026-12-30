import * as React from "react";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { Plus, Star } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Field, Input, Select, Textarea, UnitInput } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/surface";
import { ApiError } from "@/lib/api";
import { useMyStringers, useSaveJob } from "@/hooks/use-bag";
import { fromDateInput, toDateInput } from "@/lib/format";
import { ROUGH_DATE_NOTE } from "@shared/reminders";
import type { BagRacket, StringJobJson } from "@/lib/types";
import { StringerForm } from "./StringerForm";
import { Burst, Shake } from "@/components/motion";
import { cn } from "@/lib/utils";

type Values = {
  strungAt: string;
  mains: string;
  crosses: string;
  gauge: string;
  tensionMains: string;
  tensionCrosses: string;
  stringerId: string;
  price: string;
  rating: number | null;
  notes: string;
};

export interface JobPrefill {
  mains?: string;
  crosses?: string;
  gauge?: string;
  tensionMains?: string;
  tensionCrosses?: string;
  recommendationRunId?: number;
}

const GAUGES = ["15L", "16", "16L", "17", "18"];

/** Log a restring (or edit an existing history entry). */
export function JobForm({
  open,
  onOpenChange,
  racket,
  job,
  prefill,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  racket: Pick<BagRacket, "id" | "nickname" | "latestJob">;
  job?: StringJobJson | null;
  prefill?: JobPrefill;
}) {
  const { t } = useTranslation("bag");
  const [values, setValues] = React.useState<Values>(() => blank());
  const [hybrid, setHybrid] = React.useState<"full" | "hybrid">("full");
  const [error, setError] = React.useState<ApiError | Error | null>(null);
  const [addingStringer, setAddingStringer] = React.useState(false);
  // The star that was just tapped, so a saved rating doesn't celebrate itself when the form opens.
  const [starred, setStarred] = React.useState<number | null>(null);
  const stringers = useMyStringers(open);
  const save = useSaveJob();

  function blank(): Values {
    return {
      strungAt: toDateInput(),
      mains: "",
      crosses: "",
      gauge: "",
      tensionMains: "",
      tensionCrosses: "",
      stringerId: "",
      price: "",
      rating: null,
      notes: "",
    };
  }

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setStarred(null);
    const source = job ?? null;
    const last = racket.latestJob;
    if (source) {
      setValues({
        strungAt: toDateInput(source.strungAt),
        mains: source.mains ?? "",
        crosses: source.crosses ?? "",
        gauge: source.gauge ?? "",
        tensionMains: source.tensionMains != null ? String(source.tensionMains) : "",
        tensionCrosses: source.tensionCrosses != null ? String(source.tensionCrosses) : "",
        stringerId: source.stringerId ? String(source.stringerId) : "",
        price: source.price != null ? String(source.price) : "",
        rating: source.rating ?? null,
        // Saving the entry replaces the guess, so the "rough date" note goes.
        notes: source.notes === ROUGH_DATE_NOTE ? "" : source.notes ?? "",
      });
      setHybrid(source.crosses && source.crosses !== source.mains ? "hybrid" : "full");
    } else {
      // A new job starts from the recommendation or the last setup — most people re-use it.
      const base = prefill ?? {
        mains: last?.mains ?? "",
        crosses: last?.crosses ?? "",
        gauge: last?.gauge ?? "",
        tensionMains: last?.tensionMains != null ? String(last.tensionMains) : "",
        tensionCrosses: last?.tensionCrosses != null ? String(last.tensionCrosses) : "",
      };
      setValues({
        ...blank(),
        mains: base.mains ?? "",
        crosses: base.crosses ?? "",
        gauge: base.gauge ?? "",
        tensionMains: base.tensionMains ?? "",
        tensionCrosses: base.tensionCrosses ?? "",
        stringerId: last?.stringerId ? String(last.stringerId) : "",
        price: last?.price != null ? String(last.price) : "",
      });
      setHybrid(base.crosses && base.crosses !== base.mains ? "hybrid" : "full");
    }
  }, [open, job, racket, prefill]);

  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const full = hybrid === "full";
    try {
      await save.mutateAsync({
        racketId: racket.id,
        jobId: job?.id,
        data: {
          // Sent as ISO text; the server coerces it to a Date.
          strungAt: fromDateInput(values.strungAt) as unknown as Date,
          mains: values.mains,
          crosses: full ? null : values.crosses,
          gauge: values.gauge,
          tensionMains: values.tensionMains || null,
          tensionCrosses: full ? null : values.tensionCrosses || null,
          stringerId: values.stringerId ? Number(values.stringerId) : null,
          price: values.price || null,
          rating: values.rating,
          notes: values.notes,
          ...(prefill?.recommendationRunId && !job ? { recommendationRunId: prefill.recommendationRunId } : {}),
        },
      });
      toast.success(job ? t("jobForm.historyUpdated") : t("jobForm.logged", { name: racket.nickname }), {
        description: job ? undefined : t("jobForm.clockReset"),
      });
      onOpenChange(false);
    } catch (err) {
      setError(err as Error);
    }
  }

  const fieldError = (f: string) => (error instanceof ApiError && error.field === f ? error.message : null);

  return (
    <>
      <Sheet
        open={open && !addingStringer}
        onOpenChange={onOpenChange}
        title={job ? t("jobForm.editTitle") : t("jobForm.logTitle")}
        description={job ? racket.nickname : t("jobForm.desc", { name: racket.nickname })}
        footer={
          <Button form="job-form" type="submit" className="w-full" size="lg" loading={save.isPending}>
            {job ? t("jobForm.save") : t("jobForm.log")}
          </Button>
        }
      >
        <Shake when={error}>
          <form id="job-form" onSubmit={submit} className="space-y-5">
            <Field label={t("jobForm.dateStrung")} error={fieldError("strungAt")}>
              <Input type="date" value={values.strungAt} max={toDateInput()} onChange={set("strungAt")} required />
            </Field>

            <Segmented
              label={t("jobForm.setup")}
              value={hybrid}
              onChange={setHybrid}
              className="flex w-full [&>button]:min-h-11"
              options={[
                { value: "full", label: t("jobForm.full") },
                { value: "hybrid", label: t("jobForm.hybrid") },
              ]}
            />

            <div className={cn("grid gap-3", hybrid === "hybrid" && "sm:grid-cols-2")}>
              <Field label={hybrid === "hybrid" ? t("jobForm.mains") : t("jobForm.string")} error={fieldError("mains")}>
                <Input value={values.mains} onChange={set("mains")} placeholder="Luxilon ALU Power" autoCapitalize="words" />
              </Field>
              {hybrid === "hybrid" && (
                <Field label={t("jobForm.crosses")} error={fieldError("crosses")}>
                  <Input value={values.crosses} onChange={set("crosses")} placeholder="Babolat VS Touch" autoCapitalize="words" />
                </Field>
              )}
            </div>

            <div className={cn("grid gap-3", hybrid === "hybrid" ? "grid-cols-2" : "grid-cols-1")}>
              <Field label={hybrid === "hybrid" ? t("jobForm.mainsTension") : t("jobForm.tension")} error={fieldError("tensionMains")}>
                <UnitInput unit="lbs" value={values.tensionMains} onChange={set("tensionMains")} placeholder="52" />
              </Field>
              {hybrid === "hybrid" && (
                <Field label={t("jobForm.crossesTension")} error={fieldError("tensionCrosses")}>
                  <UnitInput unit="lbs" value={values.tensionCrosses} onChange={set("tensionCrosses")} placeholder="50" />
                </Field>
              )}
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">{t("jobForm.gauge")}</p>
              <div className="flex flex-wrap gap-2">
                {GAUGES.map((g) => (
                  <Chip key={g} selected={values.gauge === g} onClick={() => setValues((v) => ({ ...v, gauge: v.gauge === g ? "" : g }))}>
                    {g}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <Field label={t("jobForm.stringer")} optional>
                <Select value={values.stringerId} onChange={set("stringerId")}>
                  <option value="">{stringers.data?.length ? t("jobForm.choose") : t("jobForm.none")}</option>
                  {stringers.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.stringerName}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="button" variant="secondary" size="icon" className="mb-[0.1875rem]" onClick={() => setAddingStringer(true)} aria-label={t("jobForm.addStringer")}>
                <Plus />
              </Button>
            </div>

            <Field label={t("jobForm.price")} optional error={fieldError("price")}>
              <UnitInput unit="USD" value={values.price} onChange={set("price")} placeholder="28" />
            </Field>

            <div>
              <p className="mb-2 text-sm font-medium">
                {t("jobForm.how")} <span className="font-normal text-faint">{t("optional", { ns: "common" })}</span>
              </p>
              <div className="-ml-2 flex gap-1" role="radiogroup" aria-label={t("jobForm.rating")}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={values.rating === n}
                    aria-label={t("jobForm.star", { count: n })}
                    onClick={() => {
                      setStarred(values.rating === n ? null : n);
                      setValues((v) => ({ ...v, rating: v.rating === n ? null : n }));
                    }}
                    className="grid size-11 place-items-center rounded-full transition-transform duration-150 active:scale-90"
                  >
                    <Burst on={starred === n}>
                      <Star strokeWidth={1.5} className={cn("size-7 transition-colors duration-200", values.rating && n <= values.rating ? "fill-ink text-ink" : "text-faint")} />
                    </Burst>
                  </button>
                ))}
              </div>
            </div>

            <Field label={t("jobForm.notes")} optional>
              <Textarea value={values.notes} onChange={set("notes")} rows={2} placeholder={t("jobForm.notesPh")} />
            </Field>

            {error && !(error instanceof ApiError && error.field) && (
              <p className="text-[0.9375rem] leading-snug text-danger" role="alert">
                {error.message}
              </p>
            )}
          </form>
        </Shake>
      </Sheet>
      <StringerForm
        open={addingStringer}
        onOpenChange={setAddingStringer}
        onSaved={(s) => setValues((v) => ({ ...v, stringerId: String(s.id) }))}
      />
    </>
  );
}
