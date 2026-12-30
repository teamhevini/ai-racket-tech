import * as React from "react";
import { lazy, Suspense } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowRight, ArrowUpRight, ChevronRight, Sparkles } from "lucide-react";
import { InstallApp } from "@/components/InstallApp";
import { Draw } from "@/components/Draw";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/surface";
import { JobForm } from "@/features/JobForm";
import { ReminderCard } from "@/features/ReminderCard";
import { RacketForm } from "@/features/RacketForm";
import { JoinedStringers } from "@/features/market/JoinedStringers";
import { ACTIVE_STATUSES, type PlayerBooking } from "@/features/market/types";
import { CourtButton } from "@/features/home/CourtButton";
import { RestringPanel, StartPanel } from "@/features/home/RestringPanel";
import { StringLife } from "@/features/home/StringLife";
import { useBag, useMyStringers } from "@/hooks/use-bag";
import { useMe } from "@/hooks/use-me";
import type { BagRacket } from "@/lib/types";

const Landing = lazy(() => import("./Landing"));

/** Remembers that this device was signed in, so Home can show its own loading screen right away. */
const HINT = "10is-member";
const hinted = () => {
  try {
    return localStorage.getItem(HINT) === "1";
  } catch {
    return false;
  }
};

function greeting(t: TFunction) {
  const h = new Date().getHours();
  return h < 12 ? t("greeting.morning") : h < 18 ? t("greeting.afternoon") : t("greeting.evening");
}

export default function Home() {
  const { signedIn, loading } = useMe();
  React.useEffect(() => {
    if (loading) return;
    try {
      if (signedIn) localStorage.setItem(HINT, "1");
      else localStorage.removeItem(HINT);
    } catch {
      /* private mode */
    }
  }, [signedIn, loading]);
  if (loading) return hinted() ? <Waiting /> : <div className="min-h-[80vh]" />;
  if (!signedIn) {
    return (
      <Suspense fallback={<div className="min-h-[80vh]" />}>
        <Landing />
      </Suspense>
    );
  }
  return <Dashboard />;
}

const GRID = "grid gap-3 lg:grid-cols-[2fr_1fr]";
const none = () => undefined;

/** Home before we know anything: the big card with its ring filling up. */
function Waiting() {
  return (
    <Page className="pt-2 sm:pt-6">
      <div className="mb-4 h-10 sm:mb-6 sm:h-14" />
      <div className={GRID}>
        <RestringPanel rackets={[]} selected={null} onSelect={none} onLog={none} loading />
        <div className="flex flex-col gap-3">
          <StringLife racketId={null} />
          <CourtButton />
        </div>
      </div>
    </Page>
  );
}

/** Most urgent first; rackets that were never logged go last. */
const urgency = (r: BagRacket) => (r.reminderEnabled ? 0 : 10_000) + (r.reminder.daysLeft ?? 5_000);

function Dashboard() {
  const { t } = useTranslation("home");
  const { me } = useMe();
  const bag = useBag();
  const [adding, setAdding] = React.useState(false);
  const [logFor, setLogFor] = React.useState<BagRacket | null>(null);
  const [picked, setPicked] = React.useState<number | null>(null);

  const rackets = [...(bag.data?.rackets ?? [])].sort((a, b) => urgency(a) - urgency(b));
  const selected = rackets.find((r) => r.id === picked) ?? rackets[0] ?? null;
  const empty = !bag.isLoading && !bag.isError && rackets.length === 0;

  return (
    <Page className="pt-2 sm:pt-6">
      <h1 className="display mb-4 truncate pb-1 text-[1.875rem] leading-[1.15] sm:mb-6 sm:text-5xl">
        {empty
          ? me.firstName
            ? t("start.welcomeNamed", { name: me.firstName })
            : t("start.welcome")
          : me.firstName
            ? t("greeting.named", { greeting: greeting(t), name: me.firstName })
            : greeting(t)}
      </h1>

      <JoinedStringers className="mb-3" />

      {bag.isError ? (
        <EmptyState
          title={t("loadError")}
          body={(bag.error as Error).message}
          action={
            <Button onClick={() => bag.refetch()}>
              {t("actions.tryAgain", { ns: "common" })}
            </Button>
          }
        />
      ) : empty ? (
        <NewAccount onAdd={() => setAdding(true)} />
      ) : (
        <>
          {bag.data && <ReminderCard bag={bag.data} className="mb-3" />}
          <div className={GRID}>
            <RestringPanel rackets={rackets} selected={selected} onSelect={setPicked} onLog={setLogFor} loading={bag.isLoading} className="lg:min-h-[33rem]" />
            <div className="flex flex-col gap-3">
              <StringLife racketId={selected?.id ?? null} className="lg:flex-1" />
              <CourtButton />
              <div className="hidden lg:block">
                <AtTheShop />
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
            <div className="lg:hidden">
              <AtTheShop />
            </div>
            <Shortcut href="/setup" label={t("short.strings")} title={t("short.stringsTitle")} note={t("short.stringsNote")} />
            {/* The phone has tabs for these two; a wide screen has room to say more. */}
            <Shortcut className="max-lg:hidden" href="/bag" label={t("short.bag")} title={t("short.bagTitle", { count: rackets.length })} note={rackets[0] ? t("short.bagNote", { name: rackets[0].nickname }) : undefined} />
            <YourStringer className="max-lg:hidden" />
          </div>
        </>
      )}

      <InstallApp dismissible className="mt-3" />

      <p className="mt-8 text-center text-sm text-muted">
        <Link href="/business" className="inline-flex min-h-11 items-center gap-1 hover:text-ink">
          {t("dash.bizQ")} <span className="font-medium text-ink">{t("dash.bizLink")}</span> <ArrowRight className="size-3.5" />
        </Link>
      </p>

      <RacketForm open={adding} onOpenChange={setAdding} />
      {logFor && <JobForm open={!!logFor} onOpenChange={(v) => !v && setLogFor(null)} racket={logFor} />}
    </Page>
  );
}

function Shortcut({ href, label, title, note, className }: { href: string; label: string; title: string; note?: string; className?: string }) {
  return (
    <Link href={href} className={`lift flex h-full min-h-[6.25rem] flex-col justify-between gap-3 rounded-3xl bg-surface p-4 lg:p-5 ${className ?? ""}`}>
      <span className="flex items-start justify-between gap-2 text-[0.9375rem] text-muted">
        {label}
        <Draw>
          <ArrowUpRight className="size-[1.125rem]" />
        </Draw>
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 text-[1.0625rem] font-semibold leading-tight lg:text-lg">{title}</span>
        {note && <span className="mt-0.5 hidden truncate text-sm text-muted lg:block">{note}</span>}
      </span>
    </Link>
  );
}

/** A racket at a 10IS shop right now, or the way to find a stringer. */
function AtTheShop() {
  const { t } = useTranslation("home");
  const bookings = useQuery<PlayerBooking[]>({ queryKey: ["/api/bookings"], staleTime: 30_000 });
  const b = (bookings.data ?? []).find((x) => ACTIVE_STATUSES.includes(x.status));
  if (!b) return <Shortcut href="/stringers" label={t("short.stringer")} title={t("short.stringerTitle")} note={t("short.stringerNote")} />;
  const there = b.status === "in_progress" || b.status === "ready";
  return <Shortcut href="/bookings" label={there ? t("short.shop") : t("short.booking")} title={t(`badge.${b.status}`, { ns: "market" })} note={b.shop.name} />;
}

function YourStringer({ className }: { className?: string }) {
  const { t } = useTranslation("home");
  const saved = useMyStringers();
  const s = saved.data?.[0];
  return s ? (
    <Shortcut className={className} href="/stringers?tab=mine" label={t("short.yours")} title={s.stringerName} note={s.stringerAddress ?? undefined} />
  ) : (
    <Shortcut className={className} href="/rackets" label={t("short.catalog")} title={t("short.catalogTitle")} note={t("short.catalogNote")} />
  );
}

function NewAccount({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation("home");
  return (
    <div className={GRID}>
      <StartPanel onAdd={onAdd} className="min-h-[20rem] lg:min-h-[30rem]" />
      <div className="flex flex-col gap-3">
        <h2 className="mt-4 px-1 text-[1.0625rem] font-semibold lg:mt-0">{t("start.nextTitle")}</h2>
        <ol start={2} className="divide-y divide-line rounded-3xl bg-surface">
          {[2, 3].map((n) => (
            <li key={n} className="flex items-center gap-4 px-4 py-3.5">
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink text-[0.9375rem] font-bold text-bg">
                {n}
              </span>
              <span>
                <span className="block font-semibold">{t(`start.step${n}`)}</span>
                <span className="block text-[0.9375rem] text-muted">{t(`start.step${n}Body`)}</span>
              </span>
            </li>
          ))}
        </ol>
        <Link href="/setup" className="lift flex min-h-14 items-center gap-3 rounded-3xl bg-surface px-4 font-semibold">
          <Draw>
            <Sparkles className="size-5" />
          </Draw>
          <span className="flex-1">{t("start.unsure")}</span>
          <ChevronRight className="size-5 text-muted" />
        </Link>
        <CourtButton />
      </div>
    </div>
  );
}
