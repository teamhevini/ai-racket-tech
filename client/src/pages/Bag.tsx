import * as React from "react";
import { Link, Redirect } from "wouter";
import { Trans, useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/surface";
import { UpgradeCard } from "@/components/UpgradeCard";
import { RacketCard } from "@/features/RacketCard";
import { RacketForm } from "@/features/RacketForm";
import { ReminderCard } from "@/features/ReminderCard";
import { JobForm } from "@/features/JobForm";
import { StartPanel } from "@/features/home/RestringPanel";
import { DotRing } from "@/components/DotRing";
import type { BagRacket } from "@/lib/types";
import { useBag } from "@/hooks/use-bag";
import { useMe } from "@/hooks/use-me";

const order = { overdue: 0, "due-soon": 1, fresh: 2, never: 3 } as const;

export default function Bag() {
  const { t } = useTranslation("bag");
  const { t: tc } = useTranslation("common");
  const { signedIn, loading } = useMe();
  const bag = useBag(signedIn);
  const [adding, setAdding] = React.useState(() => new URLSearchParams(window.location.search).get("add") === "1");
  const [logFor, setLogFor] = React.useState<BagRacket | null>(null);

  if (!loading && !signedIn) return <Redirect to={`/login?next=${encodeURIComponent(`/bag${window.location.search}`)}`} />;

  const rackets = [...(bag.data?.rackets ?? [])].sort(
    (a, b) => Number(b.reminderEnabled) - Number(a.reminderEnabled) || order[a.reminder.status] - order[b.reminder.status] || (a.reminder.daysLeft ?? 0) - (b.reminder.daysLeft ?? 0),
  );
  const limit = bag.data?.limit ?? null;
  const full = limit !== null && rackets.length >= limit;
  const next = rackets.find((r) => r.reminderEnabled && r.reminder.daysLeft !== null);

  return (
    <Page className="pt-2 sm:pt-6">
      <header className="mb-4 flex items-start justify-between gap-4 sm:mb-6">
        <div>
          <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">{tc("nav.bag")}</h1>
          {rackets.length > 0 && (
            <p className="mt-1 text-balance text-[0.9375rem] text-muted">
              {t("bag.count2", { count: rackets.length })} {next && t("bag.first", { name: next.nickname })}
            </p>
          )}
        </div>
        {rackets.length > 0 && !full && (
          <Button variant="ink" onClick={() => setAdding(true)}>
            <Plus /> {t("bag.add")}
          </Button>
        )}
      </header>

      {bag.isLoading || loading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="flex min-h-[11rem] justify-end rounded-3xl bg-surface p-4">
              <DotRing days={null} loading dot={3.5} className="w-[4.75rem]" />
            </div>
          ))}
        </div>
      ) : bag.isError ? (
        <EmptyState title={t("bag.loadError")} body={(bag.error as Error).message} action={<Button onClick={() => bag.refetch()}>{tc("actions.tryAgain")}</Button>} />
      ) : rackets.length === 0 ? (
        <StartPanel onAdd={() => setAdding(true)} className="min-h-[20rem]" />
      ) : (
        <>
          {bag.data && <ReminderCard bag={bag.data} className="mb-3" />}
          <div className="reveal grid gap-3 md:grid-cols-2">
            {rackets.map((r) => (
              <RacketCard key={r.id} racket={r} lead={r.id === (next ?? rackets[0]).id} onLog={setLogFor} />
            ))}
          </div>
        </>
      )}

      {full && <UpgradeCard className="mt-6" title={t("bag.fullTitle", { limit })} body={t("bag.fullBody")} />}

      {limit !== null && rackets.length > 0 && !full && (
        <p className="mt-4 text-center text-sm text-muted">
          <Trans t={t} i18nKey="bag.count" values={{ n: rackets.length, limit }} components={{ lnk: <Link href="/pricing" className="underline underline-offset-2" /> }} />
        </p>
      )}

      <RacketForm open={adding} onOpenChange={setAdding} />
      {logFor && <JobForm open={!!logFor} onOpenChange={(v) => !v && setLogFor(null)} racket={logFor} />}
    </Page>
  );
}
