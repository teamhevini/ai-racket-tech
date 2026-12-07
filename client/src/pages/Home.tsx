import { InstallApp } from "@/components/InstallApp";
import { JoinedStringers } from "@/features/market/JoinedStringers";
import * as React from "react";
import { lazy, Suspense } from "react";
import { Link } from "wouter";
import { ArrowRight, Briefcase, MapPin, Plus, Sparkles } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Skeleton } from "@/components/ui/surface";
import { RacketCard } from "@/features/RacketCard";
import { RacketForm } from "@/features/RacketForm";
import { JobForm } from "@/features/JobForm";
import { useBag, useMyStringers } from "@/hooks/use-bag";
import { useMe } from "@/hooks/use-me";
import type { BagRacket, ReminderJson } from "@/lib/types";
import { useTranslation, Trans } from "react-i18next";
import type { TFunction } from "i18next";

const Landing = lazy(() => import("./Landing"));

function greeting(t: TFunction) {
  const h = new Date().getHours();
  return h < 12 ? t("greeting.morning") : h < 18 ? t("greeting.afternoon") : t("greeting.evening");
}

/** Same wording rules as statusText in FreshnessRing, translated. */
function reminderText(r: ReminderJson, t: TFunction) {
  if (r.status === "never") return t("status.never");
  if (r.daysLeft === null) return "";
  if (r.daysLeft < 0) return t("status.overdue", { count: Math.abs(r.daysLeft) });
  if (r.daysLeft === 0) return t("status.today");
  if (r.daysLeft === 1) return t("status.tomorrow");
  return t("status.dueIn", { count: r.daysLeft });
}

export default function Home() {
  const { signedIn, loading } = useMe();
  if (loading) return <Page><Skeleton className="h-40 rounded-3xl" /></Page>;
  if (!signedIn) {
    return (
      <Suspense fallback={<div className="min-h-[60vh]" />}>
        <Landing />
      </Suspense>
    );
  }
  return <Dashboard />;
}

function Dashboard() {
  const { t } = useTranslation("home");
  const { me } = useMe();
  const bag = useBag();
  const stringers = useMyStringers();
  const [adding, setAdding] = React.useState(false);
  const [logFor, setLogFor] = React.useState<BagRacket | null>(null);

  const rackets = bag.data?.rackets ?? [];
  const due = rackets
    .filter((r) => r.reminderEnabled && (r.reminder.status === "overdue" || r.reminder.status === "due-soon"))
    .sort((a, b) => (a.reminder.daysLeft ?? 0) - (b.reminder.daysLeft ?? 0));
  const neverLogged = rackets.filter((r) => r.reminder.status === "never");

  return (
    <Page>
      <header className="mb-8">
        <p className="eyebrow mb-2">{greeting(t)}</p>
        <h1 className="display text-[2.75rem] leading-[1] sm:text-6xl">
          <Trans t={t} i18nKey={me.firstName ? "dash.titleNamed" : "dash.titleYou"} values={{ name: me.firstName }} components={{ em: <em className="text-brand" /> }} />
        </h1>
      </header>

      <JoinedStringers className="mb-6" />
      <InstallApp dismissible className="mb-6" />

      {bag.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 rounded-3xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      ) : rackets.length === 0 ? (
        <EmptyState
          icon={<Briefcase />}
          title={t("dash.emptyTitle")}
          body={t("dash.emptyBody")}
          action={
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button size="lg" onClick={() => setAdding(true)}>
                <Plus /> {t("dash.addRacket")}
              </Button>
              <Button asChild size="lg" variant="secondary">
                <Link href="/setup">
                  <Sparkles /> {t("dash.getSetup")}
                </Link>
              </Button>
            </div>
          }
        />
      ) : (
        <>
          {due.length > 0 && (
            <section aria-label={t("dash.dueLabel")} className="mb-8 overflow-hidden rounded-3xl bg-ink p-5 text-bg sm:p-7">
              <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-ball">{t("dash.dueEyebrow")}</p>
              <ul className="mt-3 divide-y divide-bg/10">
                {due.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                    <Link href={`/bag/${r.id}`} className="min-w-0">
                      <p className="display truncate text-2xl leading-tight">{r.nickname}</p>
                      <p className="text-sm text-bg/65">{reminderText(r.reminder, t)}</p>
                    </Link>
                    <Button variant="ball" size="sm" onClick={() => setLogFor(r)}>
                      {t("dash.doneIt")}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby="rackets-title">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="rackets-title" className="text-sm font-semibold text-muted">
                {t("dash.rackets")}
              </h2>
              <Link href="/bag" className="inline-flex items-center gap-1 text-sm font-medium text-ink hover:underline">
                {t("dash.manage")} <ArrowRight className="size-4" />
              </Link>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {rackets.map((r) => (
                <RacketCard key={r.id} racket={r} />
              ))}
            </div>
            {neverLogged.length > 0 && (
              <p className="mt-3 text-sm text-muted">
                {t("dash.tip")}
              </p>
            )}
          </section>
        </>
      )}

      <section className="mt-10 grid gap-3 sm:grid-cols-2">
        <Link href="/setup" className="group">
          <Card className="h-full p-5 transition-all duration-300 ease-spring group-hover:-translate-y-0.5 group-hover:shadow-lift">
            <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-brand">
              <Sparkles className="size-5" />
            </span>
            <h3 className="display mt-4 text-2xl">{t("dash.aiTitle")}</h3>
            <p className="mt-1 text-sm text-muted">{t("dash.aiBody")}</p>
          </Card>
        </Link>
        <Link href={stringers.data?.length ? "/stringers?tab=mine" : "/stringers"} className="group">
          <Card className="h-full p-5 transition-all duration-300 ease-spring group-hover:-translate-y-0.5 group-hover:shadow-lift">
            <span className="grid size-10 place-items-center rounded-full bg-grass-soft text-grass">
              <MapPin className="size-5" />
            </span>
            <h3 className="display mt-4 text-2xl">
              {stringers.data?.length ? t("dash.mine", { count: stringers.data.length }) : t("dash.find")}
            </h3>
            <p className="mt-1 text-sm text-muted">
              {stringers.data?.length ? t("dash.mineBody") : t("dash.findBody")}
            </p>
          </Card>
        </Link>
      </section>

      <p className="mt-10 text-center text-sm text-muted">
        <Link href="/business" className="inline-flex items-center gap-1 hover:text-ink">
          {t("dash.bizQ")} <span className="font-medium text-ink">{t("dash.bizLink")}</span> <ArrowRight className="size-3.5" />
        </Link>
      </p>

      <RacketForm open={adding} onOpenChange={setAdding} />
      {logFor && <JobForm open={!!logFor} onOpenChange={(v) => !v && setLogFor(null)} racket={logFor} />}
    </Page>
  );
}
