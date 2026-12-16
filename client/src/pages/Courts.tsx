import * as React from "react";
import { Link } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Check, Droplets, House, Lightbulb, Volleyball, type LucideIcon } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useMe } from "@/hooks/use-me";
import { currentLocale } from "@/i18n";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Court booking PREVIEW. The club, courts, times and prices below are made up, nothing on this
 * page can be booked or paid for, and the only thing it saves is "Tell me when it opens".
 */
type Extra = "lights" | "indoor" | "machine" | "water";
interface Court {
  n: number;
  surface: "hard" | "clay";
  price: number;
  extras: Extra[];
  /** One letter per hour from 5 PM, for each of the six days: o = open, x = taken. */
  days: string[];
}
const FIRST_HOUR = 17;
const COURTS: Court[] = [
  { n: 1, surface: "hard", price: 24, extras: ["lights", "water"], days: ["xxxxo", "oxxoo", "xxxxo", "xxxxx", "oooxx", "ooxxo"] },
  { n: 2, surface: "hard", price: 24, extras: ["lights", "water"], days: ["oooxx", "xoxoo", "ooxxo", "oxxxo", "xooxx", "oxoox"] },
  { n: 3, surface: "hard", price: 20, extras: ["water"], days: ["oxxxx", "ooxxx", "xxxoo", "xoxxx", "ooxxx", "xoxxx"] },
  { n: 4, surface: "clay", price: 30, extras: ["lights", "water"], days: ["xooxo", "xxoox", "oxoox", "ooxxx", "xxoox", "ooxxx"] },
  { n: 5, surface: "clay", price: 30, extras: ["lights", "water"], days: ["ooxxo", "oxxxo", "oooxx", "xxxoo", "oxxoo", "xxoox"] },
  { n: 6, surface: "hard", price: 38, extras: ["indoor", "lights", "machine", "water"], days: ["xxxoo", "xoxxo", "xxxxo", "oxxxx", "xxxox", "oxxxo"] },
];
const HOURS = COURTS[0].days[0].length;
const BUSY_NOW = 4;
const ICON: Record<Extra, LucideIcon> = { lights: Lightbulb, indoor: House, machine: Volleyball, water: Droplets };

const locale = () => (currentLocale() === "en" ? "en-US" : currentLocale());
const at = (hour: number) => new Intl.DateTimeFormat(locale(), { hour: "numeric" }).format(new Date(2026, 0, 1, hour));
const dollars = (n: number) => new Intl.NumberFormat(locale(), { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const isOpen = (c: Court, day: number, h: number) => c.days[day][h] === "o";

export default function Courts() {
  const { t } = useTranslation("courts");
  const days = React.useMemo(() => Array.from({ length: 6 }, (_, i) => new Date(Date.now() + i * 86_400_000)), []);
  const [day, setDay] = React.useState(0);
  const [pick, setPick] = React.useState<{ n: number; h: number } | null>({ n: 2, h: 1 });
  const [two, setTwo] = React.useState(false);
  const [checking, setChecking] = React.useState(false);

  const court = pick ? COURTS.find((c) => c.n === pick.n)! : null;
  const canTwo = !!court && !!pick && pick.h + 1 < HOURS && isOpen(court, day, pick.h + 1);
  const length = two && canTwo ? 2 : 1;
  const price = court ? dollars(court.price * length) : "";
  const dayName = (i: number) => (i === 0 ? t("today") : new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric" }).format(days[i]));
  const range = pick ? t("range", { day: dayName(day), from: at(FIRST_HOUR + pick.h), to: at(FIRST_HOUR + pick.h + length) }) : "";

  const choose = (n: number, h: number) => {
    setPick({ n, h });
    setTwo(false);
  };
  const changeDay = (i: number) => {
    setDay(i);
    setTwo(false);
    if (court && pick && !isOpen(court, i, pick.h)) setPick(null);
  };

  return (
    <Page className="pt-2 sm:pt-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="display min-w-0 text-[2.125rem] leading-[1.1] sm:text-5xl">Riverside Tennis Club</h1>
        <span className="shrink-0 rounded-full bg-ink px-3.5 py-1.5 text-sm font-medium text-bg">{t("preview")}</span>
      </div>
      <p className="mt-1.5 text-pretty text-[0.9375rem] leading-snug text-muted">
        {day === 0 ? t("now", { busy: BUSY_NOW, total: COURTS.length, time: at(19) }) : t("later", { total: COURTS.length, from: at(9), time: at(19) })}
      </p>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0">
          <div role="group" aria-label={t("day")} className="grid grid-cols-6 gap-1.5">
            {days.map((d, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={day === i}
                onClick={() => changeDay(i)}
                className={cn("flex h-[3.375rem] min-w-0 flex-col items-center justify-center rounded-2xl text-sm leading-tight transition-[transform,background-color,color] duration-150 ease-ios active:scale-[0.96]", day === i ? "bg-ink text-bg" : "bg-surface text-ink")}
              >
                <span className={cn("max-w-full truncate", day !== i && "text-muted")}>{i === 0 ? t("today") : new Intl.DateTimeFormat(locale(), { weekday: "short" }).format(d)}</span>
                <span className="text-[1.1875rem] font-semibold leading-none tabular">{d.getDate()}</span>
              </button>
            ))}
          </div>

          <div className="no-scrollbar relative mt-3 overflow-x-auto rounded-3xl bg-surface pb-2" tabIndex={0} role="region" aria-label={t("day")}>
            <table className="w-full min-w-[30rem] border-separate border-spacing-x-1 border-spacing-y-1.5">
              <thead>
                <tr className="text-sm text-muted">
                  <th scope="col" className="sticky left-0 z-10 w-[7rem] bg-surface pl-3 text-left font-normal">
                    {t("priceHour")}
                  </th>
                  {Array.from({ length: HOURS }, (_, h) => (
                    <th key={h} scope="col" className="h-9 whitespace-nowrap font-normal">
                      {at(FIRST_HOUR + h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COURTS.map((c) => (
                  <tr key={c.n}>
                    <th scope="row" className="sticky left-0 z-10 bg-surface pl-3 text-left font-normal">
                      <span className="flex items-center gap-2.5">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink text-[0.9375rem] font-bold text-bg">{c.n}</span>
                        <span className="text-sm leading-tight">
                          <span className="block first-letter:uppercase">{t(`surface.${c.surface}`)}</span>
                          <span className="block text-muted">{dollars(c.price)}</span>
                        </span>
                      </span>
                    </th>
                    {Array.from({ length: HOURS }, (_, h) => {
                      const open = isOpen(c, day, h);
                      const on = pick?.n === c.n && h >= pick.h && h < pick.h + length;
                      const state = on ? t("picked") : open ? t("open") : t("taken");
                      return (
                        <td key={h} className="p-0 text-center">
                          {open ? (
                            <button
                              type="button"
                              aria-pressed={on}
                              aria-label={t("slot", { court: t("court", { n: c.n }), time: at(FIRST_HOUR + h), state })}
                              onClick={() => choose(c.n, h)}
                              className={cn("h-[2.875rem] w-full min-w-[3.75rem] rounded-xl px-1 text-sm font-semibold transition-[transform,background-color,color] duration-150 ease-ios active:scale-[0.95]", on ? "bg-ink text-bg" : "bg-surface-2 text-ink hover:bg-line")}
                            >
                              {state}
                            </button>
                          ) : (
                            <span className="grid h-[2.875rem] min-w-[3.75rem] place-items-center text-sm text-faint">{state}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-balance px-1 text-sm text-muted">{t("previewNote")}</p>
        </div>

        <section aria-live="polite" className="sticky bottom-3 z-20 rounded-3xl bg-surface p-4 max-lg:shadow-lift lg:top-24 lg:bottom-auto lg:p-5">
          {court && pick ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[1.1875rem] font-semibold leading-snug tracking-[-0.015em]">{t("courtOn", { n: court.n, surface: t(`surface.${court.surface}`) })}</h2>
                  <p className="text-[0.9375rem] text-muted">{range}</p>
                </div>
                <p className="shrink-0 text-right">
                  <span className="display block text-[2.125rem] leading-[0.95]">{price}</span>
                  <span className="text-sm text-muted">{t("noFees")}</span>
                </p>
              </div>
              <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
                {court.extras.map((x) => {
                  const Icon = ICON[x];
                  return (
                    <li key={x} className="flex items-center gap-1.5">
                      <Icon className="size-4" strokeWidth={1.75} aria-hidden /> {t(`extra.${x}`)}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 flex gap-2">
                <div role="group" aria-label={t("length")} className="flex shrink-0 gap-0.5 rounded-full bg-surface-2 p-[3px]">
                  {[1, 2].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={length === n}
                      disabled={n === 2 && !canTwo}
                      title={n === 2 && !canTwo ? t("twoHoursTaken") : undefined}
                      onClick={() => setTwo(n === 2)}
                      className={cn("h-11 min-w-[3.375rem] rounded-full px-2 text-[0.9375rem] font-semibold transition-colors duration-150 disabled:text-faint", length === n && "bg-ink text-bg")}
                    >
                      {t("hours", { n })}
                    </button>
                  ))}
                </div>
                <Button className="h-[3.125rem] min-w-0 flex-1 px-3" onClick={() => setChecking(true)}>
                  {t("book", { n: court.n })}
                </Button>
              </div>
              <p className="mt-2.5 text-center text-sm text-muted">{canTwo ? t("cancel") : t("twoHoursTaken")}</p>
            </>
          ) : (
            <p className="py-4 text-center font-medium">{t("pick")}</p>
          )}
        </section>
      </div>

      {court && <CheckBooking open={checking} onOpenChange={setChecking} court={court} range={range} price={price} />}
    </Page>
  );
}

function CheckBooking({ open, onOpenChange, court, range, price }: { open: boolean; onOpenChange: (v: boolean) => void; court: Court; range: string; price: string }) {
  const { t } = useTranslation("courts");
  const [strung, setStrung] = React.useState(false);
  const rows = [
    [t("check.court"), t("courtOn", { n: court.n, surface: t(`surface.${court.surface}`) })],
    [t("check.time"), range],
    [t("check.pay"), t("check.total", { price })],
    [t("check.plans"), t("cancel")],
  ];
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t("check.title")}>
      <dl className="divide-y divide-line rounded-3xl bg-surface-2 px-4">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-3">
            <dt className="shrink-0 text-muted">{k}</dt>
            <dd className="text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        aria-pressed={strung}
        onClick={() => setStrung((v) => !v)}
        className="mt-3 flex w-full items-center justify-between gap-3 rounded-3xl bg-surface-2 px-4 py-3 text-left transition-transform duration-150 ease-ios active:scale-[0.985]"
      >
        <span>
          <span className="block font-semibold">{t("check.string")}</span>
          <span className="block text-[0.9375rem] text-muted">{t("check.stringBody")}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 font-semibold">
          {strung && <Check className="size-4" aria-hidden />}
          {strung ? t("check.added") : t("check.add")}
        </span>
      </button>
      <TellMe />
    </Sheet>
  );
}

const KEY = ["/api/courts/waitlist"] as const;

/** Where the preview ends: nothing was booked, and one button to hear when it opens. */
function TellMe() {
  const { t } = useTranslation("courts");
  const { signedIn } = useMe();
  const qc = useQueryClient();
  const q = useQuery<{ joined: boolean }>({ queryKey: KEY, enabled: signedIn });
  const toggle = useMutation({
    mutationFn: (join: boolean) => api<{ joined: boolean }>(join ? "PUT" : "DELETE", KEY[0]),
    onSuccess: (r) => qc.setQueryData(KEY, r),
  });
  const joined = !!q.data?.joined;
  const look = "mt-3 w-full";
  return (
    <section className="mt-3 rounded-3xl bg-surface-2 p-4">
      <h3 className="text-[1.1875rem] font-semibold leading-snug">{t("end.title")}</h3>
      <p className="mt-1 text-[0.9375rem] leading-snug text-muted" aria-live="polite">
        {joined ? t("end.onBody") : t("end.body")}
      </p>
      {signedIn ? (
        <Button size="lg" variant={joined ? "ink" : "primary"} className={look} aria-pressed={joined} loading={toggle.isPending} disabled={q.isLoading} onClick={() => toggle.mutate(!joined)}>
          {joined && <Check aria-hidden />}
          {joined ? t("end.on") : t("end.tell")}
        </Button>
      ) : (
        <Button asChild size="lg" className={look}>
          <Link href="/signup?next=/courts">{t("end.join")}</Link>
        </Button>
      )}
      {toggle.isError && (
        <p role="alert" className="reveal mt-2 text-sm text-danger">
          {t("end.failed")}
        </p>
      )}
    </section>
  );
}
