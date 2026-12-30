import * as React from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { X } from "lucide-react";
import { reminderIsDue, type RoughRestring } from "@shared/reminders";
import { Button } from "@/components/ui/button";
import { Card, Chip } from "@/components/ui/surface";
import { ROUGH_CHIPS } from "@/features/rough-restring";
import { useEmailReminders } from "@/hooks/use-bag";
import type { BagRacket, BagResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "10is-reminder-card-dismissed";
const DISMISS_DAYS = 30;

/** They tapped our "your reminders are off" email, so an earlier "not now" shouldn't hide what it sent them to. */
const fromEmail = () => new URLSearchParams(window.location.search).get("utm_campaign") === "reminders-on";

function dismissedRecently() {
  if (fromEmail()) return false;
  try {
    const t = Number(localStorage.getItem(DISMISS_KEY));
    return !!t && Date.now() - t < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/**
 * For players who saved a racket before reminder emails were part of saving one. It only asks:
 * nothing turns on until they tap the button, and nobody who opted out sees it.
 * On a racket's own page it's about that racket and stays, because the page shows its reminder switch.
 */
export function ReminderCard({ bag, racket: only, className }: { bag: BagResponse; racket?: BagRacket; className?: string }) {
  const { t } = useTranslation("bag");
  const turnOn = useEmailReminders();
  const [hidden, setHidden] = React.useState(dismissedRecently);
  const [strung, setStrung] = React.useState<RoughRestring | null>(null);
  const [ask, setAsk] = React.useState(false);

  // A racket with a restring logged needs no date, so it's the shorter question.
  const wanted = (only ? [only] : bag.rackets).filter((r) => r.reminderEnabled);
  const racket = wanted.find((r) => r.latestJob) ?? wanted[0];
  if ((hidden && !only) || bag.emailReminders || bag.emailOptOut || !racket) return null;
  const needsDate = !racket.latestJob;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
    setHidden(true);
  }

  function submit() {
    if (needsDate && !strung) return setAsk(true);
    turnOn.mutate(
      { racketId: racket.id, lastRestrung: needsDate ? strung : null },
      { onSuccess: (r) => toast.success(t("remindCard.on"), { description: reminderIsDue(r.reminder) ? t("remindCard.onDue") : undefined }) },
    );
  }

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[1.0625rem] font-semibold leading-snug">{t("remindCard.title")}</h2>
          <p className="mt-0.5 text-[0.9375rem] leading-snug text-muted">
            {t(needsDate ? "remindCard.bodyDate" : "remindCard.body", { name: racket.nickname })}
          </p>
        </div>
        {!only && (
          <button type="button" onClick={dismiss} aria-label={t("remindCard.notNow")} className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-ink">
            <X className="size-5" strokeWidth={1.75} />
          </button>
        )}
      </div>
      {needsDate && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("rough.q")}>
          {ROUGH_CHIPS.map((c) => (
            <Chip key={c.v} selected={strung === c.v} onClick={() => setStrung(c.v)}>
              {t(c.key)}
            </Chip>
          ))}
        </div>
      )}
      {ask && !strung && needsDate && (
        <p className="mt-2 text-[0.9375rem] text-danger" role="alert">
          {t("remindCard.pickFirst")}
        </p>
      )}
      <Button variant="ink" className="mt-3" onClick={submit} loading={turnOn.isPending}>
        {t("remindCard.button")}
      </Button>
    </Card>
  );
}
