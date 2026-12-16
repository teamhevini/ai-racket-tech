import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Inbox, Plus, Sparkles, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmSheet } from "@/components/ui/sheet";
import { PopNumber } from "@/components/motion";
import { EmptyState, Segmented, Skeleton } from "@/components/ui/surface";
import { SAMPLE_PLATFORM_FEE_PCT } from "@shared/tiers";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { cents } from "@/features/market/types";
import { useTranslation } from "react-i18next";
import { JobSheet, notSet, useDueText, useShopCurrency } from "./JobSheet";
import { MachineMode } from "./MachineMode";
import { WalkInSheet } from "./WalkInSheet";
import type { BookingStatus, QueueItem } from "./types";
import { PRIMARY_NEXT, stringText, tensionText, useSetStatus } from "./util";

/** Titles and empty lines live in console.json under queue.columns.<key>. */
type Column = { key: "requests" | "todo" | "machine" | "ready"; statuses: BookingStatus[] };
const COLUMNS: Column[] = [
  { key: "requests", statuses: ["requested"] },
  { key: "todo", statuses: ["accepted"] },
  { key: "machine", statuses: ["in_progress"] },
  { key: "ready", statuses: ["ready"] },
];

const byDue = (a: QueueItem, b: QueueItem) => Number(b.rush) - Number(a.rush) || new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();

/** Re-render every minute so "due in 3h" stays honest. */
function useNow() {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function Queue() {
  const [view, setView] = React.useState<"active" | "done">("active");
  const [openId, setOpenId] = React.useState<number | null>(null);
  const [machineId, setMachineId] = React.useState<number | null>(null);
  const [walkIn, setWalkIn] = React.useState(false);
  const active = useQuery<QueueItem[]>({ queryKey: ["/api/shop/queue?view=active"], refetchInterval: 60_000 });
  const done = useQuery<QueueItem[]>({ queryKey: ["/api/shop/queue?view=done"], enabled: view === "done" });
  const now = useNow();
  const { t } = useTranslation("console");

  const jobs = active.data ?? [];
  const groups = COLUMNS.map((c) => ({ ...c, items: jobs.filter((j) => c.statuses.includes(j.status)).sort(byDue) }));
  /** The job at the top of the list gets the one accent button. */
  const first = groups.find((g) => g.items.length)?.items[0];
  const dueToday = jobs.filter((j) => (j.status === "accepted" || j.status === "in_progress") && new Date(j.dueAt).getTime() < now + 86_400_000).length;

  const closeMachine = React.useCallback(() => setMachineId(null), []);
  const openMachine = (id: number) => {
    setOpenId(null);
    setMachineId(id);
  };

  return (
    <div>
      <dl className="grid max-w-xl grid-cols-4 gap-3">
        <Count label={t("queue.tiles.new")} value={groups[0].items.length} />
        <Count label={t("queue.tiles.stringing")} value={groups[2].items.length} />
        <Count label={t("queue.tiles.ready")} value={groups[3].items.length} />
        <Count label={t("queue.tiles.dueToday")} value={dueToday} />
      </dl>

      <div className="mt-7 flex items-center justify-between gap-3">
        <Segmented
          label={t("queue.view")}
          value={view}
          onChange={setView}
          options={[
            { value: "active", label: `${t("queue.active")}${jobs.length ? ` · ${jobs.length}` : ""}` },
            { value: "done", label: t("queue.done") },
          ]}
        />
        <Button variant="ink" className="hidden md:inline-flex" onClick={() => setWalkIn(true)}>
          <Plus /> {t("common.walkIn")}
        </Button>
      </div>

      <div className="mt-6">
        {view === "active" ? (
          active.isLoading ? (
            <div className="grid gap-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className={cn("rounded-3xl lg:h-64", i ? "h-32" : "h-64")} />
              ))}
            </div>
          ) : active.isError ? (
            <EmptyState title={t("queue.loadError")} body={(active.error as Error).message} action={<Button onClick={() => active.refetch()}>{t("common.tryAgain")}</Button>} />
          ) : jobs.length === 0 ? (
            <EmptyState
              icon={<Inbox />}
              title={t("queue.emptyTitle")}
              body={t("queue.emptyBody")}
              action={
                <Button size="lg" onClick={() => setWalkIn(true)}>
                  <Plus /> {t("queue.addWalkIn")}
                </Button>
              }
            />
          ) : (
            <div className="grid gap-10 lg:grid-cols-4 lg:gap-4">
              {groups.map((g) => (
                <section key={g.key} className={cn("min-w-0", g.items.length === 0 && "hidden lg:block")} aria-labelledby={`col-${g.key}`}>
                  <header className="mb-3 flex items-baseline gap-2">
                    <h2 id={`col-${g.key}`} className="display text-[1.375rem] leading-tight">
                      {t(`queue.columns.${g.key}.title`)}
                    </h2>
                    <span className="text-[1.0625rem] tabular text-muted">{g.items.length}</span>
                  </header>
                  {g.items.length === 0 ? (
                    <p className="text-[0.9375rem] text-muted">{t(`queue.columns.${g.key}.empty`)}</p>
                  ) : (
                    <ul className="reveal divide-y divide-line overflow-hidden rounded-3xl bg-surface">
                      {g.items.map((j) => (
                        <li key={j.id}>
                          <Job job={j} now={now} first={j.id === first?.id} onOpen={() => setOpenId(j.id)} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )
        ) : (
          <DoneList query={done} onOpen={setOpenId} />
        )}
      </div>

      {/* Thumb-reachable walk-in button on phones, sitting above the tab bar.
          Hidden on an empty queue, where the empty state has its own big button. */}
      {!(view === "active" && !active.isLoading && jobs.length === 0) && (
      <button
        type="button"
        onClick={() => setWalkIn(true)}
        className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-[35] inline-flex h-14 items-center gap-2 rounded-full bg-ink pl-4 pr-5 text-[1.0625rem] font-semibold text-bg shadow-lift transition-transform active:scale-95 md:hidden"
      >
        <Plus className="size-5" /> {t("common.walkIn")}
      </button>
      )}

      <JobSheet id={openId} onClose={() => setOpenId(null)} onMachine={openMachine} />
      <WalkInSheet open={walkIn} onOpenChange={setWalkIn} />
      {machineId != null && <MachineMode id={machineId} onClose={closeMachine} />}
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end">
      <dt className="mt-1 text-[0.8125rem] leading-tight text-muted">{label}</dt>
      <dd className={cn("display text-[2.125rem] leading-none tabular", !value && "text-muted")}>{value}</dd>
    </div>
  );
}

/** One job: who, what, how tight, when, and the button that moves it on. The first job is drawn large. */
function Job({ job, now, first, onOpen }: { job: QueueItem; now: number; first: boolean; onOpen: () => void }) {
  const setStatus = useSetStatus();
  const [declining, setDeclining] = React.useState(false);
  const next = PRIMARY_NEXT[job.status];
  const { t } = useTranslation("console");
  const due = useDueText()(job.dueAt, now);
  const tension = tensionText(job.tensionMains, job.tensionCrosses);
  const pending = setStatus.isPending;
  const go = (status: BookingStatus) => setStatus.mutate({ id: job.id, status, name: job.customerName, app: !!job.playerUserId });
  const details = [
    job.gauge && t("common.gauge", { gauge: job.gauge }),
    job.playerSuppliesString && t("common.ownString"),
    job.source === "walk-in" && t("common.walkIn"),
    job.notes && t("queue.hasNotes"),
  ].filter(Boolean);

  const timing = (job.status !== "ready" || job.rush) && (
    <span className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem] tabular", due.overdue ? "font-semibold text-danger" : due.soon ? "font-semibold text-ink" : "text-muted")}>
      {job.rush && (
        <span className="inline-flex items-center gap-1 rounded-lg bg-ink px-1.5 py-1 text-xs font-semibold leading-none text-bg">
          <Zap className="size-3" aria-hidden /> {t("common.rush")}
        </span>
      )}
      {job.status !== "ready" && due.text}
    </span>
  );

  return (
    <article>
      <button type="button" onClick={onOpen} className="block w-full px-4 pb-3 pt-4 text-left transition-colors active:bg-surface-2 sm:px-5 lg:px-4" aria-label={t("queue.openJob", { name: job.customerName })}>
        {first && timing && <span className="mb-3 block">{timing}</span>}
        <span className={cn("flex gap-x-4 gap-y-2", first ? "flex-col" : "items-start justify-between lg:flex-col")}>
          <span className={cn("flex shrink-0 items-baseline gap-1.5", !first && "order-2 lg:order-none")}>
            <span className={cn("display tabular", first ? "-ml-[0.05em] text-[4.5rem] leading-[0.9] lg:text-[3.5rem] lg:leading-[0.9]" : "text-[2.125rem] leading-[0.9]")}>{first && tension ? <PopNumber value={tension} /> : tension ?? "—"}</span>
            {tension && <span className={cn("text-muted", first ? "text-[1.0625rem]" : "text-sm")}>lbs</span>}
          </span>
          <span className={cn("block min-w-0", first && "mt-1")}>
            <span className="block truncate text-[1.0625rem] font-semibold leading-snug">{job.customerName}</span>
            <span className="block truncate text-[0.9375rem] leading-snug text-muted">{job.racketLabel}</span>
            <span className="block truncate text-[0.9375rem] leading-snug">{notSet(stringText(job), t)}</span>
          </span>
        </span>
        {details.length > 0 && <span className="mt-1 block truncate text-sm text-muted">{details.join(" · ")}</span>}
        {job.sample && (
          <span className="mt-2 flex gap-2 text-sm font-medium">
            <Sparkles className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            {t("queue.sample", { title: job.sample.title, amount: cents(Math.round((job.sample.fee * (100 - SAMPLE_PLATFORM_FEE_PCT)) / 100)) })}
          </span>
        )}
      </button>

      {next && (
        <div className="flex items-center gap-2 px-4 pb-4 sm:px-5 lg:flex-wrap lg:px-4">
          {!first && timing && <span className="mr-auto">{timing}</span>}
          {job.status === "requested" && (
            <Button variant={first ? "secondary" : "ghost"} size={first ? "lg" : "md"} className={cn(first ? "lg:px-4" : "ml-auto px-4")} disabled={pending} onClick={() => setDeclining(true)}>
              {t("job.decline")}
            </Button>
          )}
          <Button
            variant={first ? "primary" : "secondary"}
            size={first ? "lg" : "md"}
            className={cn(first ? "flex-1 lg:px-4" : job.status !== "requested" && "ml-auto")}
            loading={pending}
            onClick={() => go(next.to)}
          >
            {t(`next.${job.status}`, { defaultValue: next.label })}
          </Button>
        </div>
      )}

      <ConfirmSheet
        open={declining}
        onOpenChange={setDeclining}
        title={t("queue.declineTitle", { name: job.customerName.split(" ")[0] })}
        body={t("queue.declineBody")}
        confirmLabel={t("job.decline")}
        loading={pending}
        onConfirm={() => setStatus.mutate({ id: job.id, status: "declined", name: job.customerName, app: !!job.playerUserId }, { onSuccess: () => setDeclining(false) })}
      />
    </article>
  );
}

function DoneList({ query, onOpen }: { query: { data?: QueueItem[]; isLoading: boolean; isError: boolean; error: unknown; refetch: () => void }; onOpen: (id: number) => void }) {
  const { t } = useTranslation("console");
  const currency = useShopCurrency();
  if (query.isLoading) return <Skeleton className="h-64 rounded-3xl" />;
  if (query.isError) return <EmptyState title={t("queue.doneError")} body={(query.error as Error).message} action={<Button onClick={() => query.refetch()}>{t("common.tryAgain")}</Button>} />;
  const rows = query.data ?? [];
  if (!rows.length) return <EmptyState icon={<ClipboardList />} title={t("queue.doneEmptyTitle")} body={t("queue.doneEmptyBody")} />;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
      {rows.map((j) => (
        <li key={j.id}>
          <button type="button" onClick={() => onOpen(j.id)} className="flex min-h-16 w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-surface-2 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[1.0625rem] font-semibold">
                {j.customerName} <span className="font-normal text-muted">· {j.racketLabel}</span>
              </p>
              <p className="truncate text-sm text-muted">
                {notSet(stringText(j), t)} · {formatShortDate(j.dropOffAt)}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[1.375rem] font-bold leading-tight tabular">{tensionText(j.tensionMains, j.tensionCrosses) ?? "—"}</p>
              <p className={cn("text-sm tabular", j.status === "collected" ? "text-ink" : "text-muted")}>
                {t(`status.${j.status}`)}
                {j.priceCents != null && j.status === "collected" ? ` · ${cents(j.priceCents, currency)}` : ""}
              </p>
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
