import * as React from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, X, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { notSet, useDueText } from "./JobSheet";
import type { JobDetail } from "./types";
import { stringText, useSetStatus } from "./util";
import { useEdgeColor } from "@/hooks/use-theme";

const fmt = (n: number | null | undefined) => (n == null ? "—" : Number.isInteger(n) ? String(n) : n.toFixed(1));

type WakeLockSentinelLike = { release: () => Promise<void> };
type WakeLockNav = Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } };

/** As large as the screen allows: two digits fill the width, "52.5" gets a little less. */
const size = (n: number | null | undefined, vw: number, vh: number) => `min(${fmt(n).length > 2 ? vw * 0.62 : vw}vw, ${vh}dvh)`;

/**
 * Full-screen, high-contrast view for when the racket is clamped in.
 * Gigantic tension, the string, and one button.
 */
export function MachineMode({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery<JobDetail>({ queryKey: [`/api/shop/bookings/${id}`] });
  const setStatus = useSetStatus();
  const b = q.data?.booking;
  const started = React.useRef(false);
  const { t } = useTranslation("console");
  const dueText = useDueText();
  useEdgeColor("rgb(10, 11, 10)");

  // Keep the screen awake and lock page scroll while the overlay is up.
  React.useEffect(() => {
    let lock: WakeLockSentinelLike | null = null;
    (navigator as WakeLockNav).wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => {});
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      lock?.release().catch(() => {});
    };
  }, [onClose]);

  // Opening machine mode on a queued job means it's on the machine now.
  React.useEffect(() => {
    if (b && b.status === "accepted" && !started.current) {
      started.current = true;
      setStatus.mutate({ id: b.id, status: "in_progress", name: b.customerName, app: !!b.playerUserId });
    }
  }, [b, setStatus]);

  const done = () => {
    if (!b) return;
    setStatus.mutate({ id: b.id, status: "ready", name: b.customerName, app: !!b.playerUserId }, { onSuccess: onClose });
  };

  const sameTension = b && (b.tensionCrosses == null || b.tensionCrosses === b.tensionMains);
  const due = b ? dueText(b.dueAt) : null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("machine.title")}
      className="pointer-events-auto fixed inset-0 z-[70] flex flex-col pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] bg-[rgb(10_11_10)] text-white animate-in fade-in-0 duration-300"
    >
      <div className="flex items-start justify-between gap-4 px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <div className="min-w-0">
          <p className="text-[0.9375rem] text-white/65">{t("machine.title")}</p>
          {b && (
            <p className="mt-0.5 truncate text-lg font-semibold">
              {b.customerName} · <span className="font-normal text-white/75">{b.racketLabel}</span>
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("machine.exit")}
          className="grid size-14 shrink-0 place-items-center rounded-full bg-white/10 transition active:scale-95"
        >
          <X className="size-6" />
        </button>
      </div>

      {!b ? (
        <div className="grid flex-1 place-items-center">
          <Loader2 className="size-10 animate-spin text-white/50" />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-6 overflow-y-auto px-5 py-6">
          <div className="flex flex-wrap items-center gap-2">
            {b.rush && (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-base font-bold leading-none text-black">
                <Zap className="size-4" aria-hidden /> {t("common.rush")}
              </span>
            )}
            {due && <span className={due.overdue ? "text-xl font-semibold text-[rgb(255_122_138)]" : "text-xl text-white/75"}>{due.text}</span>}
          </div>

          {sameTension ? (
            <div>
              <p className="-ml-[0.04em] font-bold leading-[0.8] tracking-[-0.04em] tabular " style={{ fontSize: size(b.tensionMains, 62, 44) }}>{fmt(b.tensionMains)}</p>
              <p className="mt-4 text-xl text-white/75">{t("machine.both")}</p>
            </div>
          ) : (
            <dl className="divide-y divide-white/15 landscape:grid landscape:grid-cols-2 landscape:gap-8 landscape:divide-y-0">
              {([["job.mains", b.tensionMains], ["job.crosses", b.tensionCrosses]] as const).map(([k, n]) => (
                <div key={k} className="flex items-end justify-between gap-4 py-5 landscape:flex-col landscape:items-start landscape:py-0">
                  <dt className="pb-1 text-xl text-white/75">{t(k)}</dt>
                  <dd className="-ml-[0.04em] font-bold leading-[0.8] tracking-[-0.04em] tabular" style={{ fontSize: size(n, 44, 30) }}>
                    {fmt(n)}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <div className="space-y-1">
            <p className="text-3xl font-semibold leading-tight sm:text-4xl">{notSet(stringText({ ...b, string: q.data?.string ?? null }), t)}</p>
            <p className="text-xl text-white/75">
              {[b.gauge && t("common.gauge", { gauge: b.gauge }), q.data?.racket?.stringPattern && t("machine.pattern", { pattern: q.data.racket.stringPattern }), b.playerSuppliesString && t("common.ownString")]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>

          {(b.notes || b.shopNotes) && (
            <div className="space-y-2 border-t border-white/15 pt-5 text-xl leading-snug">
              {b.notes && <p>{t("common.quoted", { text: b.notes })}</p>}
              {b.shopNotes && <p className="text-white/75">{t("machine.shopNote", { note: b.shopNotes })}</p>}
            </div>
          )}
        </div>
      )}

      <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
        <button
          type="button"
          onClick={done}
          disabled={!b || setStatus.isPending || b.status === "ready"}
          className="flex h-20 w-full items-center justify-center gap-3 rounded-full bg-brand text-2xl font-bold text-brand-ink transition active:scale-[0.98] disabled:opacity-60"
        >
          {setStatus.isPending ? <Loader2 className="size-7 animate-spin" /> : <Check className="size-8" />}
          {t("machine.done")}
        </button>
      </div>
    </div>,
    document.body,
  );
}
