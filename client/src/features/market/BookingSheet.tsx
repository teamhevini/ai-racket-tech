import * as React from "react";
import { Link, useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Gift, Minus, Package, Plus, Search, X } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { Chip, Skeleton } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { useBag } from "@/hooks/use-bag";
import { useDebounce } from "@/hooks/use-debounce";
import { api, ApiError } from "@/lib/api";
import { fromDateInput, racketName, toDateInput } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Shake, SwapText } from "@/components/motion";
import { RunBy10is } from "./bits";
import { cents, stringName, type BookingPrefill, type CatalogString, type MarketShop, type StringDetailResponse } from "./types";
import { currentLocale } from "@/i18n";
import i18n from "i18next";
import { useTranslation } from "react-i18next";

export type BookingSheetShop = Pick<MarketShop, "slug" | "name" | "labourCents" | "rushCents" | "turnaroundHours"> &
  Partial<Pick<MarketShop, "acceptingBookings" | "affiliatedWith10is" | "currency" | "country">>;

type StringChoice =
  | { kind: "none" }
  | { kind: "catalog"; string: Pick<CatalogString, "id" | "brandName" | "model" | "family" | "setPriceCents"> }
  | { kind: "text"; mains: string; crosses?: string | null }
  | { kind: "own"; label: string };

const DEFAULT_TENSION = 52;
const DAYS = 14;

// English keeps the browser's own date order (US or UK); other languages use their own.
const dateLocale = () => (currentLocale() === "en" ? undefined : currentLocale());

function dayChips() {
  const out: Array<{ value: string; top: string; bottom: string }> = [];
  const wk = new Intl.DateTimeFormat(dateLocale(), { weekday: "short" });
  for (let i = 0; i < DAYS; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    out.push({ value: toDateInput(d), top: i === 0 ? i18n.t("sheet.today", { ns: "market" }) : i === 1 ? i18n.t("sheet.tomorrow", { ns: "market" }) : wk.format(d), bottom: String(d.getDate()) });
  }
  return out;
}

function readyBy(day: string, shop: BookingSheetShop, rush: boolean) {
  const hours = rush ? Math.max(4, Math.round(shop.turnaroundHours / 2)) : shop.turnaroundHours;
  const d = new Date(new Date(fromDateInput(day)).getTime() + hours * 3_600_000);
  return new Intl.DateTimeFormat(dateLocale(), { weekday: "short", month: "short", day: "numeric", hour: "numeric" }).format(d);
}

/**
 * Book a restring at a 10IS shop. Bottom sheet on phones.
 * Pre-fill comes from a reminder, a recommendation, a sample programme or a string page.
 */
export function BookingSheet({
  open,
  onOpenChange,
  shop,
  prefill,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  shop: BookingSheetShop;
  prefill?: BookingPrefill;
}) {
  const { signedIn, loading: meLoading } = useMe();
  const { t } = useTranslation("market");
  const [location, navigate] = useLocation();
  const qc = useQueryClient();
  const bag = useBag(open && signedIn);
  const rackets = bag.data?.rackets ?? [];
  const sample = !!prefill?.sampleProgramId;

  const [racketId, setRacketId] = React.useState<number | "other" | null>(null);
  const [racketLabel, setRacketLabel] = React.useState("");
  const [choice, setChoice] = React.useState<StringChoice>({ kind: "none" });
  const [picking, setPicking] = React.useState(false);
  const [mains, setMains] = React.useState(DEFAULT_TENSION);
  const [crosses, setCrosses] = React.useState(DEFAULT_TENSION);
  const [day, setDay] = React.useState(() => toDateInput());
  const [rush, setRush] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [shareHistory, setShareHistory] = React.useState(true);
  const [error, setError] = React.useState<{ message: string; field?: string } | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Resolve a pre-filled catalogue string so we can show its name and set price.
  const prefString = useQuery<StringDetailResponse>({
    queryKey: [`/api/strings/${prefill?.stringId}`],
    enabled: open && !!prefill?.stringId,
  });

  // Reset from the pre-fill every time the sheet opens.
  React.useEffect(() => {
    if (!open) return;
    setError(null);
    setPicking(false);
    setRush(false);
    setNotes("");
    setShareHistory(true);
    setDay(toDateInput());
    const tm = prefill?.tensionMains ?? DEFAULT_TENSION;
    setMains(tm);
    setCrosses(prefill?.tensionCrosses ?? tm);
    setRacketId(prefill?.savedRacketId ?? null);
    setRacketLabel(prefill?.racketLabel ?? "");
    if (prefill?.stringId) setChoice({ kind: "none" }); // filled in once the string loads
    else if (prefill?.mains) setChoice({ kind: "text", mains: prefill.mains, crosses: prefill.crosses });
    else setChoice({ kind: "none" });
  }, [open, prefill]);

  React.useEffect(() => {
    if (open && prefString.data && prefill?.stringId === prefString.data.id) {
      setChoice({ kind: "catalog", string: prefString.data });
    }
  }, [open, prefString.data, prefill?.stringId]);

  // Default to the only racket in the bag.
  React.useEffect(() => {
    // Preselect the racket that most needs strings (fewest days left), so the common case is one tap.
    if (open && racketId === null && !prefill?.racketLabel && rackets.length > 0) {
      const byDue = [...rackets].sort((a, b) => (a.reminder.daysLeft ?? 9999) - (b.reminder.daysLeft ?? 9999));
      setRacketId(byDue[0].id);
    }
  }, [open, racketId, rackets, prefill?.racketLabel]);

  // Catalogue string prices are US dollars; a shop pricing in another currency quotes the string itself.
  const cur = shop.currency ?? "USD";
  const dollars = cur === "USD";
  const stringCents = choice.kind === "catalog" && dollars ? (choice.string.setPriceCents ?? 0) : 0;
  const rushCents = rush ? shop.rushCents : 0;
  const total = sample ? 0 : shop.labourCents + stringCents + rushCents;

  function setMainsLinked(v: number) {
    if (crosses === mains) setCrosses(v);
    setMains(v);
  }

  async function submit() {
    setError(null);
    const savedRacketId = typeof racketId === "number" ? racketId : null;
    if (!savedRacketId && !racketLabel.trim()) {
      setError({ message: t("sheet.whichRacket"), field: "racketLabel" });
      return;
    }
    setSaving(true);
    try {
      await api("POST", `/api/shops/${shop.slug}/bookings`, {
        savedRacketId,
        racketLabel: savedRacketId ? undefined : racketLabel.trim(),
        stringId: choice.kind === "catalog" ? choice.string.id : undefined,
        mains: choice.kind === "text" ? choice.mains : choice.kind === "own" && choice.label.trim() ? choice.label.trim() : undefined,
        crosses: choice.kind === "text" && choice.crosses ? choice.crosses : undefined,
        gauge: prefill?.gauge ?? undefined,
        tensionMains: mains,
        tensionCrosses: crosses,
        playerSuppliesString: choice.kind === "own",
        rush,
        dropOffAt: fromDateInput(day),
        notes: notes.trim() || undefined,
        shareHistory,
        recommendationRunId: prefill?.recommendationRunId ?? undefined,
        sampleProgramId: prefill?.sampleProgramId ?? undefined,
        affiliateCode: prefill?.affiliateCode ?? undefined,
        source: sample ? "sample" : (prefill?.source ?? "app"),
      });
      await qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/bookings") });
      toast.success(t("sheet.booked", { shop: shop.name }), { description: t("sheet.bookedBody") });
      onOpenChange(false);
      navigate("/bookings");
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      setError({ message: e instanceof Error ? e.message : t("sheet.bookError"), field: err?.field });
    } finally {
      setSaving(false);
    }
  }

  const title = sample ? t("sheet.claimTitle") : t("sheet.bookTitle", { shop: shop.name });

  if (!meLoading && !signedIn) {
    const next = encodeURIComponent(location + window.location.search);
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title={title} description={t("sheet.signedOutSub")}>
        <div className="space-y-3 pb-2">
          {shop.affiliatedWith10is && (
            <p className="text-[0.9375rem]">
              <RunBy10is />
            </p>
          )}
          <p className="pb-3 text-[1.0625rem] leading-normal">
            {t("sheet.signedOutBody")}
          </p>
          <Button asChild size="lg" className="w-full">
            <Link href={`/signup?next=${next}`}>{t("sheet.joinToBook")}</Link>
          </Button>
          <Button asChild variant="ghost" size="lg" className="w-full">
            <Link href={`/login?next=${next}`}>{t("sheet.haveAccount")}</Link>
          </Button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={shop.acceptingBookings === false ? t("sheet.notTaking") : t("sheet.readyIn", { count: shop.turnaroundHours })}
      footer={
        <div className="space-y-3">
          <PriceSummary
            sample={sample}
            labour={shop.labourCents}
            stringLabel={choice.kind === "catalog" ? stringName(choice.string) : null}
            stringCents={stringCents}
            stringUnpriced={choice.kind === "catalog" && (choice.string.setPriceCents == null || !dollars)}
            rushCents={rushCents}
            total={total}
            currency={cur}
          />
          {error && !error.field && (
            <p className="reveal text-sm text-danger" role="alert">
              {error.message}
            </p>
          )}
          <Button size="lg" className="w-full" onClick={submit} loading={saving} disabled={shop.acceptingBookings === false}>
            {sample ? t("sheet.claimFree") : t("sheet.request", { price: cents(total, cur) })}
          </Button>
          <p className="text-balance text-center text-xs leading-snug text-muted">{t("sheet.payAtPickup")}</p>
        </div>
      }
    >
      <div className="space-y-7">
        {shop.affiliatedWith10is && (
          <p className="text-[0.9375rem]">
            <RunBy10is />
          </p>
        )}
        {sample && prefill?.sampleTitle && (
          <div className="flex gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-[0.9375rem]">
            <Gift className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden />
            <p>
              <span className="font-semibold">{prefill.sampleTitle}</span>
              <span className="block text-sm leading-snug text-muted">{t("sheet.sampleNote")}</span>
            </p>
          </div>
        )}

        {/* Racket */}
        <section aria-labelledby="bk-racket">
          <h3 id="bk-racket" className="mb-2.5 text-[1.0625rem] font-semibold leading-snug">
            {t("sheet.racket")}
          </h3>
          {bag.isLoading ? (
            <Skeleton className="h-11 w-full rounded-full" />
          ) : (
            <div className="flex flex-wrap gap-2">
              {rackets.map((r) => (
                <Chip key={r.id} selected={racketId === r.id} onClick={() => setRacketId(r.id)} className="max-w-full truncate px-3.5 text-sm">
                  {r.nickname}
                  {racketName(r) && <span className={cn("ml-1.5 text-xs font-normal", racketId === r.id ? "text-bg/80" : "text-muted")}>{racketName(r)}</span>}
                </Chip>
              ))}
              <Chip selected={racketId === "other" || (racketId === null && !!racketLabel)} onClick={() => setRacketId("other")} className="px-3.5 text-sm">
                {rackets.length ? t("sheet.anotherRacket") : t("sheet.nameRacket")}
              </Chip>
            </div>
          )}
          {(racketId === "other" || (racketId === null && (rackets.length === 0 || !!racketLabel))) && (
            <Shake when={error?.field === "racketLabel" ? error : null} className="mt-3">
              <Input
                placeholder={t("sheet.racketPlaceholder")}
                value={racketLabel}
                onChange={(e) => setRacketLabel(e.target.value)}
                aria-invalid={error?.field === "racketLabel" || error?.field === "savedRacketId" || undefined}
                aria-label={t("sheet.racket")}
              />
            </Shake>
          )}
          {(error?.field === "racketLabel" || error?.field === "savedRacketId") && (
            <p className="reveal mt-2 text-sm text-danger" role="alert">
              {error.message}
            </p>
          )}
        </section>

        {/* String */}
        <section aria-labelledby="bk-string">
          <h3 id="bk-string" className="mb-2.5 text-[1.0625rem] font-semibold leading-snug">
            {t("sheet.string")}
          </h3>
          {sample ? (
            <StringRow
              title={choice.kind === "catalog" ? stringName(choice.string) : t("sheet.sampleString")}
              sub={t("sheet.suppliedFree")}
              icon={<Gift />}
            />
          ) : picking ? (
            <StringPicker
              onPick={(s) => {
                setChoice(s ? { kind: "catalog", string: s } : { kind: "own", label: "" });
                setPicking(false);
              }}
              onCancel={() => setPicking(false)}
            />
          ) : (
            <>
              {choice.kind === "catalog" && (
                <StringRow
                  title={stringName(choice.string)}
                  sub={`${choice.string.family}${choice.string.setPriceCents && dollars ? ` · ${t("common.perSet", { price: cents(choice.string.setPriceCents) })}` : ""}`}
                  onChange={() => setPicking(true)}
                />
              )}
              {choice.kind === "text" && (
                <StringRow
                  title={choice.crosses ? `${choice.mains} / ${choice.crosses}` : choice.mains}
                  sub={t("sheet.fromSetup")}
                  onChange={() => setPicking(true)}
                />
              )}
              {choice.kind === "own" && (
                <div className="space-y-2">
                  <StringRow title={t("sheet.bringOwn")} sub={t("sheet.labourOnly")} icon={<Package />} onChange={() => setPicking(true)} />
                  <Input
                    placeholder={t("sheet.whichString")}
                    value={choice.label}
                    onChange={(e) => setChoice({ kind: "own", label: e.target.value })}
                    aria-label={t("sheet.whichStringLabel")}
                  />
                </div>
              )}
              {choice.kind === "none" && (
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => setPicking(true)}>
                    <Search /> {t("sheet.chooseString")}
                  </Button>
                  <Button variant="secondary" onClick={() => setChoice({ kind: "own", label: "" })}>
                    <Package /> {t("sheet.bringMyOwn")}
                  </Button>
                  <p className="col-span-2 text-sm leading-snug text-muted">{t("sheet.leaveIt")}</p>
                </div>
              )}
            </>
          )}
          {error?.field === "stringId" && (
            <p className="reveal mt-2 text-sm text-danger" role="alert">
              {error.message}
            </p>
          )}
        </section>

        {/* Tension */}
        <section aria-labelledby="bk-tension">
          <h3 id="bk-tension" className="mb-2.5 text-[1.0625rem] font-semibold leading-snug">
            {t("sheet.tension")}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <Stepper label={t("sheet.mains")} lower={t("sheet.lowerMains")} raise={t("sheet.raiseMains")} value={mains} onChange={setMainsLinked} />
            <Stepper label={t("sheet.crosses")} lower={t("sheet.lowerCrosses")} raise={t("sheet.raiseCrosses")} value={crosses} onChange={setCrosses} />
          </div>
          {(error?.field === "tensionMains" || error?.field === "tensionCrosses") && (
            <p className="reveal mt-2 text-sm text-danger" role="alert">
              {error.message}
            </p>
          )}
        </section>

        {/* Drop-off */}
        <section aria-labelledby="bk-day">
          <div className="mb-2.5 flex items-baseline justify-between gap-3">
            <h3 id="bk-day" className="shrink-0 text-[1.0625rem] font-semibold leading-snug">
              {t("sheet.dropOffDay")}
            </h3>
            <span className="text-right text-sm text-muted">{t("sheet.readyApprox", { when: readyBy(day, shop, rush) })}</span>
          </div>
          <div role="radiogroup" aria-label={t("sheet.dropOffDay")} className="flex flex-wrap gap-2 pb-1">
            {dayChips().map((d) => {
              const on = d.value === day;
              return (
                <button
                  key={d.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setDay(d.value)}
                  className={cn(
                    "flex h-16 w-14 shrink-0 flex-col items-center justify-center rounded-2xl transition-[transform,background-color,color] duration-150 ease-ios active:scale-95",
                    on ? "bg-ink text-bg" : "bg-surface-2 text-ink hover:bg-line",
                  )}
                >
                  <span className={cn("text-xs", on ? "text-bg/80" : "text-muted")}>{d.top}</span>
                  <span className="text-[1.1875rem] font-semibold leading-tight tabular">{d.bottom}</span>
                </button>
              );
            })}
          </div>
          {error?.field === "dropOffAt" && (
            <p className="reveal mt-2 text-sm text-danger" role="alert">
              {error.message}
            </p>
          )}
        </section>

        {/* Extras */}
        <section className="space-y-5 rounded-2xl bg-surface-2 p-4">
          {!sample && (
            <Switch
              checked={rush}
              onCheckedChange={setRush}
              label={t("sheet.rushJob", { price: cents(shop.rushCents, cur) })}
              description={t("sheet.rushBody", { count: Math.max(4, Math.round(shop.turnaroundHours / 2)) })}
            />
          )}
          <Switch
            checked={shareHistory}
            onCheckedChange={setShareHistory}
            label={t("sheet.shareHistory")}
            description={t("sheet.shareHistoryBody")}
          />
        </section>

        <Field label={t("sheet.notes")} optional>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("sheet.notesPlaceholder")} maxLength={600} />
        </Field>
      </div>
    </Sheet>
  );
}

function PriceSummary({
  sample,
  labour,
  stringLabel,
  stringCents,
  stringUnpriced,
  rushCents,
  total,
  currency,
}: {
  sample: boolean;
  labour: number;
  stringLabel: string | null;
  stringCents: number;
  /** A catalogue string with no confirmed price: the shop prices it at drop-off. */
  stringUnpriced?: boolean;
  rushCents: number;
  total: number;
  currency: string;
}) {
  const { t } = useTranslation("market");
  if (sample) {
    return (
      <div className="flex items-center justify-between text-[0.9375rem]">
        <span className="text-muted">{t("common.brandFundedSample")}</span>
        <span className="text-[1.0625rem] font-bold tabular">{t("common.free")}</span>
      </div>
    );
  }
  return (
    <dl className="space-y-1.5 text-[0.9375rem]">
      <div className="flex justify-between gap-3">
        <dt className="text-muted">{t("sheet.labour")}</dt>
        <dd className="tabular">{cents(labour, currency)}</dd>
      </div>
      {stringCents > 0 && (
        <div className="flex justify-between gap-3">
          <dt className="truncate text-muted">{stringLabel}</dt>
          <dd className="tabular">{cents(stringCents, currency)}</dd>
        </div>
      )}
      {stringUnpriced && (
        <div className="flex justify-between gap-3">
          <dt className="truncate text-muted">{stringLabel}</dt>
          <dd className="text-muted">{t("sheet.pricedByShop")}</dd>
        </div>
      )}
      {rushCents > 0 && (
        <div className="flex justify-between gap-3">
          <dt className="text-muted">{t("common.rush")}</dt>
          <dd className="tabular">{cents(rushCents, currency)}</dd>
        </div>
      )}
      <div className="flex justify-between gap-3 border-t border-line pt-2 text-[1.0625rem] font-bold">
        <dt>{stringUnpriced ? t("sheet.totalPlusString") : t("sheet.total")}</dt>
        <dd className="tabular">
          <SwapText>{cents(total, currency)}</SwapText>
        </dd>
      </div>
    </dl>
  );
}

function StringRow({ title, sub, icon, onChange }: { title: string; sub: string; icon?: React.ReactNode; onChange?: () => void }) {
  const { t } = useTranslation("market");
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-3">
      {icon && (
        <span className="shrink-0 [&_svg]:size-5 [&_svg]:stroke-[1.75]" aria-hidden>
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{title}</p>
        <p className="truncate text-sm text-muted first-letter:uppercase">{sub}</p>
      </div>
      {onChange && (
        <Button variant="ghost" className="-mr-2 shrink-0 px-3" onClick={onChange}>
          {t("sheet.change")}
        </Button>
      )}
    </div>
  );
}

function StringPicker({ onPick, onCancel }: { onPick: (s: CatalogString | null) => void; onCancel: () => void }) {
  const { t } = useTranslation("market");
  const [q, setQ] = React.useState("");
  const dq = useDebounce(q.trim(), 250);
  const list = useQuery<CatalogString[]>({ queryKey: [`/api/strings?q=${encodeURIComponent(dq)}&limit=40`] });
  return (
    <div className="grow-down rounded-2xl bg-surface-2">
      <div className="relative p-2">
        <Search className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input autoFocus className="bg-surface pl-10 pr-12" placeholder={t("sheet.searchStrings")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("sheet.searchStringsLabel")} />
        <button type="button" onClick={onCancel} aria-label={t("sheet.closeSearch")} className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted hover:text-ink">
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <ul className="max-h-64 overflow-y-auto border-t border-line p-1">
        <li>
          <button type="button" onClick={() => onPick(null)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-surface-2">
            <Package className="size-4 text-muted" />
            <span className="font-medium">{t("sheet.bringOwn")}</span>
          </button>
        </li>
        {list.isLoading ? (
          <li className="space-y-1 p-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </li>
        ) : (list.data ?? []).length === 0 ? (
          <li className="px-3 py-4 text-sm text-muted">{t("sheet.noMatch", { q: dq })}</li>
        ) : (
          list.data!.slice(0, 40).map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onPick(s)} className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left hover:bg-surface-2">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{stringName(s)}</span>
                  <span className="text-sm capitalize text-muted">{s.family}</span>
                </span>
                {s.setPriceCents != null && <span className="shrink-0 text-[0.9375rem] tabular text-muted">{cents(s.setPriceCents)}</span>}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

function Stepper({ label, lower, raise, value, onChange }: { label: string; lower: string; raise: string; value: number; onChange: (v: number) => void }) {
  const { t } = useTranslation("market");
  const clamp = (v: number) => Math.min(80, Math.max(30, Math.round(v * 2) / 2));
  return (
    <div className="rounded-2xl bg-surface-2 px-2.5 pb-3.5 pt-3 text-center">
      <p className="text-[0.9375rem] text-muted">{label}</p>
      <div className="mt-1 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={() => onChange(clamp(value - 1))}
          aria-label={lower}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface transition-transform duration-150 ease-ios active:scale-90 dark:bg-ink/15"
        >
          <Minus className="size-5" />
        </button>
        <p className="min-w-0 leading-none" aria-live="polite">
          <span className={cn("block font-bold tracking-[-0.04em] tabular", Number.isInteger(value) ? "text-[2.5rem]" : "text-2xl")}>{value}</span>
          <span className="mt-1 block text-sm text-muted">{t("sheet.lbs")}</span>
        </p>
        <button
          type="button"
          onClick={() => onChange(clamp(value + 1))}
          aria-label={raise}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface transition-transform duration-150 ease-ios active:scale-90 dark:bg-ink/15"
        >
          <Plus className="size-5" />
        </button>
      </div>
    </div>
  );
}

