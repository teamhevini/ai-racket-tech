import * as React from "react";
import { Link, Redirect, useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { Trans, useTranslation } from "react-i18next";
import {
  ArrowLeft,
  CalendarPlus,
  History,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, Skeleton, Stat } from "@/components/ui/surface";
import { ConfirmSheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/field";
import { FreshnessRing, statusText } from "@/components/FreshnessRing";
import { UpgradeCard } from "@/components/UpgradeCard";
import { JobForm } from "@/features/JobForm";
import { RacketForm } from "@/features/RacketForm";
import { ReminderCard } from "@/features/ReminderCard";
import { BookRestringButton } from "@/features/market/BookRestring";
import { useBag, useDeleteJob, useDeleteRacket, useRacket, useSaveJob, useSaveRacket } from "@/hooks/use-bag";
import { useMe } from "@/hooks/use-me";
import { formatDate, money, racketName, setupLabel, tensionLabel } from "@/lib/format";
import type { RacketDetail as Detail } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { JobFeel } from "@shared/schema";
import { ROUGH_DATE_NOTE } from "@shared/reminders";

type HistoryEntry = Detail["history"][number];

export default function RacketDetail() {
  const { t } = useTranslation("bag");
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const [, navigate] = useLocation();
  const { signedIn, loading } = useMe();
  const q = useRacket(id);
  const bag = useBag(signedIn).data;
  const saveRacket = useSaveRacket();
  const deleteRacket = useDeleteRacket();
  const deleteJob = useDeleteJob();

  const [logging, setLogging] = React.useState(false);
  const [editingJob, setEditingJob] = React.useState<HistoryEntry | null>(null);
  const [editingRacket, setEditingRacket] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [jobToDelete, setJobToDelete] = React.useState<HistoryEntry | null>(null);
  const [menu, setMenu] = React.useState(false);

  if (!loading && !signedIn) return <Redirect to={`/login?next=/bag/${params.id}`} />;

  if (q.isLoading || loading) {
    return (
      <Page narrow>
        <Skeleton className="mb-6 h-6 w-24" />
        <Skeleton className="h-56 rounded-3xl" />
        <Skeleton className="mt-6 h-40 rounded-2xl" />
      </Page>
    );
  }

  if (q.isError || !q.data) {
    return (
      <Page narrow>
        <EmptyState
          title={t("detail.notFound")}
          body={t("detail.notFoundBody")}
          action={
            <Button asChild variant="secondary">
              <Link href="/bag">{t("detail.backToBag")}</Link>
            </Button>
          }
        />
      </Page>
    );
  }

  const { racket, history, hiddenJobs, totalJobs, stats, recommendations } = q.data;
  const r = racket.reminder;
  const latest = racket.latestJob;

  async function toggleReminders(v: boolean) {
    try {
      await saveRacket.mutateAsync({ id: racket.id, data: { reminderEnabled: v } });
      toast.success(!v ? t("detail.paused") : bag && !bag.emailReminders ? t("detail.onNoEmail") : t("detail.on"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Page narrow>
      <div className="mb-4 flex items-center justify-between">
        <Button asChild variant="ghost" size="sm" className="-ml-3 hidden md:inline-flex">
          <Link href="/bag">
            <ArrowLeft /> {t("detail.myBag")}
          </Link>
        </Button>
        <div className="relative ml-auto">
          <Button variant="ghost" size="icon" aria-label={t("detail.options")} aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
            <MoreHorizontal />
          </Button>
          {menu && (
            <>
              <button className="fixed inset-0 z-10 cursor-default" aria-hidden tabIndex={-1} onClick={() => setMenu(false)} />
              <div className="absolute right-0 z-20 mt-1 w-56 origin-top-right rounded-2xl bg-surface p-1 shadow-lift grow-down">
                <button
                  className="flex w-full items-center gap-2 min-h-11 rounded-xl px-3 text-[0.9375rem] hover:bg-surface-2"
                  onClick={() => {
                    setMenu(false);
                    setEditingRacket(true);
                  }}
                >
                  <Pencil className="size-4" /> {t("detail.edit")}
                </button>
                <button
                  className="flex w-full items-center gap-2 min-h-11 rounded-xl px-3 text-[0.9375rem] text-danger hover:bg-surface-2"
                  onClick={() => {
                    setMenu(false);
                    setConfirmDelete(true);
                  }}
                >
                  <Trash2 className="size-4" /> {t("detail.remove")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-surface p-6 sm:p-8">
        <div className="relative flex items-center gap-5">
          <FreshnessRing reminder={r} size={104} stroke={9} />
          <div className="min-w-0">
            <h1 className="display line-clamp-2 break-words pb-0.5 text-[2.125rem] leading-[1.1] sm:text-5xl">{racket.nickname}</h1>
            {racketName(racket) && <p className="mt-1 truncate text-[0.9375rem] text-muted">{racketName(racket)}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {racket.reminderEnabled ? <Badge className={cn(r.status === "overdue" && "text-danger")}>{statusText(r)}</Badge> : <Badge>{t("detail.paused")}</Badge>}
              {r.dueAt && <Badge>{t("detail.next", { date: formatDate(r.dueAt) })}</Badge>}
            </div>
          </div>
        </div>

        {latest && (
          <dl className="relative mt-6 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-5">
            <div className="col-span-2 min-w-0">
              <dt className="text-sm text-muted">{t("detail.strings")}</dt>
              <dd className="mt-0.5 text-[0.9375rem] font-medium">{setupLabel(latest.mains, latest.crosses) ?? t("detail.notRecorded")}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">{t("detail.tension")}</dt>
              <dd className="mt-0.5 text-[0.9375rem] font-medium tabular">{tensionLabel(latest.tensionMains, latest.tensionCrosses) ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">{t("detail.strung")}</dt>
              <dd className="mt-0.5 text-[0.9375rem] font-medium">{formatDate(latest.strungAt)}</dd>
            </div>
          </dl>
        )}

        {(r.status === "overdue" || r.status === "due-soon") && (
          <BookRestringButton size="lg" className="relative mt-6 w-full" prefill={{ savedRacketId: racket.id, source: "reminder" }} />
        )}

        <div className={cn("relative grid grid-cols-2 gap-2 sm:flex", r.status === "overdue" || r.status === "due-soon" ? "mt-2" : "mt-6")}>
          <Button size="lg" variant={r.status === "overdue" || r.status === "due-soon" ? "secondary" : "primary"} className="col-span-2 sm:flex-1" onClick={() => setLogging(true)}>
            <Plus /> {t("detail.logRestring")}
          </Button>
          <Button asChild variant="secondary" size="lg">
            <Link href={`/setup?racket=${racket.id}`}>
              <Sparkles /> {t("detail.newSetup")}
            </Link>
          </Button>
          {r.dueAt ? (
            <Button asChild variant="secondary" size="lg">
              <a href={`/api/bag/rackets/${racket.id}/reminder.ics`} download>
                <CalendarPlus /> {t("detail.calendar")}
              </a>
            </Button>
          ) : (
            <Button asChild variant="secondary" size="lg">
              <Link href="/stringers">
                <MapPin /> {t("detail.stringers")}
              </Link>
            </Button>
          )}
        </div>
      </section>

      {latest && <FeelCheckIn job={latest} />}

      {/* This racket's switch only counts once the account's emails are on, so say when they're off. */}
      {bag && <ReminderCard bag={bag} racket={racket} className="mt-3" />}

      {/* Reminder settings */}
      <Card className="mt-3 p-5 [&_label+p]:text-sm [&_label]:text-[1.0625rem]">
        <Switch
          checked={racket.reminderEnabled}
          onCheckedChange={toggleReminders}
          disabled={saveRacket.isPending}
          label={t("detail.reminders")}
          description={
            <>
              <Trans
                t={t}
                i18nKey={racket.restringIntervalDays ? "detail.everyOwn" : r.material === "poly" ? "detail.everyPoly" : r.material === "soft" ? "detail.everySoft" : "detail.everyAuto"}
                values={{ days: r.intervalDays, hours: racket.hoursPerWeek ?? 3 }}
                components={{ b: <strong className="font-semibold text-ink" /> }}
              />{" "}
              <button className="relative font-medium text-ink underline underline-offset-2 after:absolute after:-inset-x-3 after:-inset-y-3.5" onClick={() => setEditingRacket(true)}>
                {t("detail.adjust")}
              </button>
            </>
          }
        />
        {bag?.emailOptOut && !bag.emailReminders && racket.reminderEnabled && (
          <p className="mt-3 border-t border-line pt-3 text-sm leading-snug">
            <Trans t={t} i18nKey="detail.emailsOff" components={{ lnk: <Link href="/account?tab=notifications" className="font-medium underline underline-offset-2" /> }} />
          </p>
        )}
      </Card>

      {/* Stats */}
      {stats && stats.restrings > 1 && (
        <div className="mt-3 grid grid-cols-3 gap-3">
          <Card className="p-4">
            <Stat label={t("detail.statRestrings")} value={stats.restrings} hint={t("detail.since", { date: formatDate(stats.firstStrungAt) })} />
          </Card>
          <Card className="p-4">
            <Stat label={t("detail.avgGap")} value={stats.averageDaysBetween ? `${stats.averageDaysBetween}d` : "—"} />
          </Card>
          <Card className="p-4">
            <Stat label={stats.totalSpent ? t("detail.spent") : t("detail.avgTension")} value={stats.totalSpent ? money(stats.totalSpent) : stats.averageTension ? `${stats.averageTension}` : "—"} />
          </Card>
        </div>
      )}

      {/* History */}
      <section className="mt-12" aria-labelledby="history-title">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <p className="eyebrow mb-1">{t("detail.historyEyebrow")}</p>
            <h2 id="history-title" className="display text-[1.375rem] leading-tight">
              {t("detail.historyTitle")}
            </h2>
          </div>
          {totalJobs > 0 && <span className="text-sm text-muted">{t("detail.total", { count: totalJobs })}</span>}
        </div>

        {history.length === 0 ? (
          <EmptyState
            icon={<History />}
            title={t("detail.noRestrings")}
            body={t("detail.noRestringsBody")}
            action={
              <Button onClick={() => setLogging(true)}>
                <Plus /> {t("detail.logRestring")}
              </Button>
            }
          />
        ) : (
          <ol className="relative space-y-3 before:absolute before:bottom-4 before:left-[0.9rem] before:top-4 before:w-px before:bg-line">
            {history.map((j, i) => (
              <li key={j.id} className="relative pl-10 animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
                <span
                  aria-hidden
                  className={cn(
                    "absolute left-1.5 top-5 size-[0.85rem] rounded-full ring-4 ring-bg",
                    i === 0 ? "bg-ink" : "bg-faint/50",
                  )}
                />
                <HistoryCard entry={j} onEdit={() => setEditingJob(j)} onDelete={() => setJobToDelete(j)} />
              </li>
            ))}
          </ol>
        )}

        {hiddenJobs > 0 && (
          <UpgradeCard
            className="mt-4"
            title={t("detail.hiddenTitle", { count: hiddenJobs })}
            body={t("detail.hiddenBody")}
          />
        )}
      </section>

      {recommendations.length > 0 && (
        <section className="mt-12">
          <p className="eyebrow mb-1">{t("detail.aiEyebrow")}</p>
          <h2 className="display mb-4 text-[1.375rem] leading-tight">{t("detail.aiTitle")}</h2>
          <div className="space-y-2">
            {recommendations.map((rec) => (
              <Link
                key={rec.id}
                href={`/recommendation/${rec.id}`}
                className="flex items-center justify-between gap-3 lift rounded-3xl bg-surface p-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-[1.0625rem] font-semibold leading-snug">
                    {rec.output.setup.mains.exampleStrings[0] ?? rec.output.setup.mains.stringFamily}
                  </p>
                  <p className="text-[0.9375rem] text-muted">
                    <span className="tabular">{rec.output.setup.mains.tension} lbs</span> · {formatDate(rec.createdAt)}
                  </p>
                </div>
                <span className="shrink-0 text-[0.9375rem] capitalize text-muted">{t(`detail.conf.${rec.confidence}`)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <JobForm open={logging} onOpenChange={setLogging} racket={racket} />
      <JobForm open={!!editingJob} onOpenChange={(v) => !v && setEditingJob(null)} racket={racket} job={editingJob} />
      <RacketForm open={editingRacket} onOpenChange={setEditingRacket} racket={racket} />
      <ConfirmSheet
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("detail.removeTitle", { name: racket.nickname })}
        body={t("detail.removeBody", { count: totalJobs })}
        confirmLabel={t("detail.removeConfirm")}
        loading={deleteRacket.isPending}
        onConfirm={async () => {
          await deleteRacket.mutateAsync(racket.id);
          toast.success(t("detail.removed", { name: racket.nickname }));
          navigate("/bag");
        }}
      />
      <ConfirmSheet
        open={!!jobToDelete}
        onOpenChange={(v) => !v && setJobToDelete(null)}
        title={t("detail.deleteTitle")}
        body={jobToDelete ? t("detail.deleteBody", { date: formatDate(jobToDelete.strungAt) }) : ""}
        confirmLabel={t("detail.deleteConfirm")}
        loading={deleteJob.isPending}
        onConfirm={async () => {
          if (jobToDelete) await deleteJob.mutateAsync(jobToDelete.id);
          setJobToDelete(null);
          toast.success(t("detail.deleted"));
        }}
      />
    </Page>
  );
}

function HistoryCard({ entry, onEdit, onDelete }: { entry: HistoryEntry; onEdit: () => void; onDelete: () => void }) {
  const { t } = useTranslation("bag");
  const setup = setupLabel(entry.mains, entry.crosses);
  const tension = tensionLabel(entry.tensionMains, entry.tensionCrosses);
  return (
    <div className="rounded-3xl bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[1.0625rem] font-semibold leading-snug">{formatDate(entry.strungAt)}</p>
          <p className="mt-0.5 truncate text-[0.9375rem]">{setup ?? <span className="text-muted">{t("detail.stringsNotRecorded")}</span>}</p>
        </div>
        <div className="-mr-2.5 -mt-2.5 flex shrink-0">
          <Button variant="ghost" size="icon" className="text-muted hover:text-ink" onClick={onEdit} aria-label={t("detail.editEntry", { date: formatDate(entry.strungAt) })}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon" className="text-muted hover:text-ink" onClick={onDelete} aria-label={t("detail.deleteEntry", { date: formatDate(entry.strungAt) })}>
            <Trash2 />
          </Button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] leading-snug">
        {tension && <span className="font-medium tabular">{tension}</span>}
        {entry.gauge && <span>{t("detail.ga", { gauge: entry.gauge })}</span>}
        {entry.stringer && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <MapPin className="size-4 shrink-0 text-muted" strokeWidth={1.75} /> {entry.stringer.stringerName}
          </span>
        )}
        {entry.price != null && <span className="tabular">{money(entry.price)}</span>}
        {entry.feel && <span>{t(`detail.feel.${entry.feel as JobFeel}`)}</span>}
        {entry.rating != null && (
          <span className="inline-flex items-center gap-1 tabular">
            <Star className="size-3.5 fill-current" /> {entry.rating}/5
          </span>
        )}
        {entry.recommendationRunId && (
          <Link href={`/recommendation/${entry.recommendationRunId}`} className="-my-2.5 inline-flex min-h-11 items-center gap-1 font-medium underline underline-offset-2">
            <Sparkles className="size-4" strokeWidth={1.75} /> {t("detail.ai")}
          </Link>
        )}
      </div>
      {entry.notes && <p className="mt-2 text-[0.9375rem] leading-snug text-muted">{entry.notes === ROUGH_DATE_NOTE ? t("rough.note") : entry.notes}</p>}
    </div>
  );
}

const DAY = 86_400_000;

/**
 * A week or so after stringing, ask how the strings play. The answer feeds the
 * next setup for this racket (softer, firmer, or the same again).
 */
function FeelCheckIn({ job }: { job: { id: number; strungAt: string; feel: string | null; mains: string | null } }) {
  const { t } = useTranslation("bag");
  const save = useSaveJob();
  const skipKey = `10is:feel-skip:${job.id}`;
  const [skipped, setSkipped] = React.useState(() => {
    try {
      // "Not yet" snoozes the question for five days rather than hiding it for good.
      return Date.now() - Number(localStorage.getItem(skipKey) ?? 0) < 5 * DAY;
    } catch {
      return false;
    }
  });
  const days = (Date.now() - new Date(job.strungAt).getTime()) / DAY;
  if (job.feel || skipped || days < 3 || days > 60) return null;

  async function answer(feel: JobFeel) {
    try {
      await save.mutateAsync({ jobId: job.id, data: { feel } });
      toast.success(t("detail.thanks"), {
        description: feel === "just_right" ? t("detail.thanksGood") : t("detail.thanksAdjust"),
      });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Card className="mt-3 p-5 pb-2">
      <p className="text-[1.0625rem] font-semibold leading-snug">{job.mains ? t("detail.feelQ", { strings: job.mains }) : t("detail.feelQGeneric")}</p>
      <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{t("detail.oneTap")}</p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {(["too_firm", "just_right", "too_soft"] as const).map((f) => (
          <Button key={f} variant="secondary" className="px-2" disabled={save.isPending} onClick={() => answer(f)}>
            {f === "too_firm" ? t("detail.tooFirm") : f === "just_right" ? t("detail.justRight") : t("detail.tooSoft")}
          </Button>
        ))}
      </div>
      <button
        type="button"
        className="mt-1 inline-flex min-h-11 items-center text-[0.9375rem] text-muted underline-offset-4 hover:underline"
        onClick={() => {
          try {
            localStorage.setItem(skipKey, String(Date.now()));
          } catch {
            /* private mode: hide for this visit only */
          }
          setSkipped(true);
        }}
      >
        {t("detail.notYet")}
      </button>
    </Card>
  );
}
