import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, Link2, Link2Off, Minus, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClearInput, Field, Input, Switch } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { api, ApiError } from "@/lib/api";
import { useDebounce } from "@/hooks/use-debounce";
import { cn } from "@/lib/utils";
import type { CatalogString } from "./types";
import { cents } from "@/features/market/types";
import { useTranslation } from "react-i18next";
import { useShopCurrency } from "./JobSheet";
import { errMsg, invalidateShop } from "./util";

/** Two round keys and one big number. `half` stacks them when mains and crosses sit side by side. */
function Stepper({ label, value, onChange, half }: { label: string; value: number; onChange: (v: number) => void; half?: boolean }) {
  const clamp = (n: number) => Math.min(90, Math.max(20, Math.round(n * 2) / 2));
  const { t } = useTranslation("console");
  const step = (d: number, name: string, Icon: typeof Minus, className: string) => (
    <button
      type="button"
      aria-label={name}
      onClick={() => onChange(clamp(value + d))}
      className={cn("grid size-14 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-[0_1px_3px_rgb(0_0_0/0.12)] transition-transform active:scale-95 dark:bg-ink/15", className)}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
  return (
    <div className="rounded-3xl bg-surface-2 px-3 py-4">
      <p className="text-center text-sm text-muted">{label}</p>
      <div className={cn("mt-1 grid items-center justify-items-center gap-x-2 gap-y-3", half ? "grid-cols-2" : "grid-cols-[auto_1fr_auto]")}>
        {step(-1, t("walkIn.lower", { label, lower: label.toLowerCase() }), Minus, half ? "order-2" : "")}
        <span className={cn("flex w-full items-baseline justify-center gap-1", half && "order-1 col-span-2")}>
          <input
            aria-label={t("walkIn.tensionAria", { label })}
            inputMode="decimal"
            value={value}
            onChange={(e) => {
              const n = parseFloat(e.target.value);
              if (Number.isFinite(n)) onChange(Math.min(90, Math.max(0, n)));
            }}
            onBlur={() => onChange(clamp(value))}
            style={{ width: `${Math.max(2, String(value).length) * 0.64}em` }}
            className="display min-w-0 rounded-lg bg-transparent text-center text-[3.5rem] leading-none tabular text-ink"
          />
          <span className="text-sm text-muted">lbs</span>
        </span>
        {step(1, t("walkIn.raise", { label, lower: label.toLowerCase() }), Plus, half ? "order-3" : "")}
      </div>
    </div>
  );
}

function StringPicker({ value, onChange }: { value: CatalogString | null; onChange: (s: CatalogString | null) => void }) {
  const [q, setQ] = React.useState("");
  const dq = useDebounce(q.trim(), 250);
  const { t } = useTranslation("console");
  // Catalogue set prices are US dollars; a shop charging in another currency quotes the string itself.
  const dollars = useShopCurrency() === "USD";
  const res = useQuery<CatalogString[]>({ queryKey: [`/api/strings?q=${encodeURIComponent(dq)}`], enabled: !value && dq.length >= 2, staleTime: 300_000 });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 py-1.5 pl-4 pr-1.5">
        <div className="min-w-0">
          <p className="truncate font-medium">
            {value.brandName} {value.model}
          </p>
          <p className="text-sm capitalize text-muted">
            {t(`family.${value.family}`, { defaultValue: value.family })}
            {value.setPriceCents != null && dollars ? ` · ${t("walkIn.setPrice", { price: cents(value.setPriceCents) })}` : ""}
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label={t("walkIn.changeString")} onClick={() => onChange(null)}>
          <X />
        </Button>
      </div>
    );
  }
  const list = (res.data ?? []).slice(0, 6);
  return (
    <div>
      <div className="relative">
        <ClearInput value={q} onClear={() => setQ("")} onChange={(e) => setQ(e.target.value)} placeholder={t("walkIn.searchPlaceholder")} className="pl-11" aria-label={t("walkIn.searchAria")} />
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      </div>
      {dq.length >= 2 && (
        <ul className="grow-down mt-2 divide-y divide-line overflow-hidden rounded-xl bg-surface-2">
          {res.isLoading ? (
            <li className="px-4 py-3 text-sm text-muted">{t("walkIn.searching")}</li>
          ) : list.length === 0 ? (
            <li className="px-4 py-3 text-sm text-muted">{t("walkIn.noMatch")}</li>
          ) : (
            list.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => (onChange(s), setQ(""))}
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-line active:bg-line"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[0.9375rem] font-medium">
                      {s.brandName} {s.model}
                    </span>
                    <span className="block text-sm capitalize text-muted">{t(`family.${s.family}`, { defaultValue: s.family })}</span>
                  </span>
                  {s.setPriceCents != null && dollars && <span className="shrink-0 text-sm tabular text-muted">{cents(s.setPriceCents)}</span>}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export function WalkInSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [racket, setRacket] = React.useState("");
  const [string, setString] = React.useState<CatalogString | null>(null);
  const [own, setOwn] = React.useState(false);
  const [mains, setMains] = React.useState(52);
  const [crosses, setCrosses] = React.useState(52);
  const [linked, setLinked] = React.useState(true);
  const [rush, setRush] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [error, setError] = React.useState<ApiError | Error | null>(null);
  const { t } = useTranslation("console");

  const reset = () => {
    setName("");
    setPhone("");
    setEmail("");
    setRacket("");
    setString(null);
    setOwn(false);
    setMains(52);
    setCrosses(52);
    setLinked(true);
    setRush(false);
    setNotes("");
    setError(null);
  };

  const create = useMutation({
    mutationFn: () =>
      api("POST", "/api/shop/walk-ins", {
        customerName: name.trim(),
        customerPhone: phone.trim() || undefined,
        customerEmail: email.trim() || undefined,
        racketLabel: racket.trim(),
        stringId: string?.id,
        tensionMains: mains,
        tensionCrosses: linked ? mains : crosses,
        rush,
        playerSuppliesString: own,
        notes: notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(t("walkIn.added", { name: name.trim().split(" ")[0] }));
      invalidateShop(qc);
      reset();
      onOpenChange(false);
    },
    onError: (e) => setError(e as Error),
  });

  const fieldError = (f: string) => (error instanceof ApiError && error.field === f ? error.message : null);
  const ready = name.trim().length > 0 && racket.trim().length > 0;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("common.walkIn")}
      description={t("walkIn.description")}
      footer={
        <Button size="lg" className="w-full" disabled={!ready} loading={create.isPending} onClick={() => create.mutate()}>
          <Check /> {t("walkIn.add")}
        </Button>
      }
    >
      <form
        className="space-y-7"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) create.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("job.customer")} error={fieldError("customerName")}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("walkIn.namePlaceholder")} autoComplete="off" autoCapitalize="words" />
          </Field>
          <Field label={t("settings.phone")} optional>
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" placeholder={t("walkIn.phonePlaceholder")} autoComplete="off" />
          </Field>
        </div>
        <Field label={t("settings.email")} optional error={fieldError("customerEmail")} hint={t("walkIn.emailHint")}>
          <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" placeholder={t("walkIn.emailPlaceholder")} autoComplete="off" autoCapitalize="none" />
        </Field>
        <Field label={t("walkIn.racket")} error={fieldError("racketLabel")}>
          <Input value={racket} onChange={(e) => setRacket(e.target.value)} placeholder={t("walkIn.racketPlaceholder")} autoComplete="off" />
        </Field>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("insights.colString")}</p>
          <StringPicker value={string} onChange={setString} />
          <div className="pt-2">
            <Switch checked={own} onCheckedChange={setOwn} label={t("walkIn.ownString")} description={t("walkIn.ownStringHint")} />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{t("walkIn.tension")}</p>
            <button
              type="button"
              onClick={() => {
                if (!linked) setCrosses(mains);
                setLinked(!linked);
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-muted hover:text-ink"
              aria-pressed={!linked}
            >
              {linked ? <Link2 className="size-4" /> : <Link2Off className="size-4" />}
              {linked ? t("walkIn.sameCrosses") : t("walkIn.separateCrosses")}
            </button>
          </div>
          <div className={cn("grid gap-3", !linked && "grid-cols-2")}>
            <Stepper
              label={linked ? t("walkIn.mainsCrosses") : t("job.mains")}
              value={mains}
              half={!linked}
              onChange={(v) => {
                setMains(v);
                if (linked) setCrosses(v);
              }}
            />
            {!linked && <Stepper label={t("job.crosses")} value={crosses} onChange={setCrosses} half />}
          </div>
        </div>

        <Switch checked={rush} onCheckedChange={setRush} label={t("walkIn.rush")} description={t("walkIn.rushHint")} />

        <Field label={t("walkIn.notes")} optional>
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("walkIn.notesPlaceholder")} autoComplete="off" />
        </Field>

        {error && !(error instanceof ApiError && error.field) && (
          <p className="text-[0.9375rem] text-danger" role="alert">
            {errMsg(error)}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
