import * as React from "react";
import { Link, Redirect } from "wouter";
import { Trans, useTranslation } from "react-i18next";
import { Briefcase, Plus } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/surface";
import { UpgradeCard } from "@/components/UpgradeCard";
import { RacketCard } from "@/features/RacketCard";
import { RacketForm } from "@/features/RacketForm";
import { BookRestringButton } from "@/features/market/BookRestring";
import { statusText } from "@/components/FreshnessRing";
import { useBag } from "@/hooks/use-bag";
import { useMe } from "@/hooks/use-me";

const order = { overdue: 0, "due-soon": 1, fresh: 2, never: 3 } as const;

export default function Bag() {
  const { t } = useTranslation("bag");
  const { t: tc } = useTranslation("common");
  const { signedIn, loading } = useMe();
  const bag = useBag(signedIn);
  const [adding, setAdding] = React.useState(() => new URLSearchParams(window.location.search).get("add") === "1");

  if (!loading && !signedIn) return <Redirect to="/login?next=/bag" />;

  const rackets = [...(bag.data?.rackets ?? [])].sort(
    (a, b) => order[a.reminder.status] - order[b.reminder.status] || (a.reminder.daysLeft ?? 0) - (b.reminder.daysLeft ?? 0),
  );
  const limit = bag.data?.limit ?? null;
  const full = limit !== null && rackets.length >= limit;
  const due = rackets.filter((r) => r.reminder.status === "overdue" || r.reminder.status === "due-soon");

  return (
    <Page>
      <PageHeader
        eyebrow={t("bag.eyebrow")}
        title={t("bag.title")}
        description={t("bag.description")}
        action={
          rackets.length > 0 && !full ? (
            <Button onClick={() => setAdding(true)}>
              <Plus /> {t("bag.add")}
            </Button>
          ) : undefined
        }
      />

      {bag.isLoading || loading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-[112px] rounded-2xl" />
          ))}
        </div>
      ) : bag.isError ? (
        <EmptyState title={t("bag.loadError")} body={(bag.error as Error).message} action={<Button onClick={() => bag.refetch()}>{tc("actions.tryAgain")}</Button>} />
      ) : rackets.length === 0 ? (
        <EmptyState
          icon={<Briefcase />}
          title={t("bag.emptyTitle")}
          body={t("bag.emptyBody")}
          action={
            <Button size="lg" onClick={() => setAdding(true)}>
              <Plus /> {t("bag.addFirst")}
            </Button>
          }
        />
      ) : (
        <>
        {due.length > 0 && (
          <section aria-label={t("bag.dueLabel")} className="mb-4 space-y-2">
            {due.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-bg sm:px-5">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{r.nickname}</p>
                  <p className="truncate text-xs text-bg/65">{statusText(r.reminder)}</p>
                </div>
                <BookRestringButton variant="ball" size="sm" className="shrink-0" prefill={{ savedRacketId: r.id, source: "reminder" }} />
              </div>
            ))}
          </section>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          {rackets.map((r, i) => (
            <div key={r.id} className="animate-fade-up" style={{ animationDelay: `${i * 50}ms` }}>
              <RacketCard racket={r} />
            </div>
          ))}
        </div>
        </>
      )}

      {full && (
        <UpgradeCard
          className="mt-6"
          title={t("bag.fullTitle", { limit })}
          body={t("bag.fullBody")}
        />
      )}

      {limit !== null && rackets.length > 0 && !full && (
        <p className="mt-4 text-center text-xs text-muted">
          <Trans t={t} i18nKey="bag.count" values={{ n: rackets.length, limit }} components={{ link: <Link href="/pricing" className="underline underline-offset-2" /> }} />
        </p>
      )}

      <RacketForm open={adding} onOpenChange={setAdding} />
    </Page>
  );
}
