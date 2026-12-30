import * as React from "react";
import { Trans, useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/surface";
import { Sheet } from "@/components/ui/sheet";
import { useInstall } from "@/lib/install";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "10is-install-dismissed";
const DISMISS_DAYS = 30;

function dismissedRecently() {
  try {
    const t = Number(localStorage.getItem(DISMISS_KEY));
    return !!t && Date.now() - t < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/**
 * "Add 10IS to your home screen". `dismissible` cards (Home) hide for 30 days when closed;
 * the Account card always shows until the app is installed.
 */
export function InstallApp({ dismissible, className }: { dismissible?: boolean; className?: string }) {
  const { platform, prompt } = useInstall();
  const { t } = useTranslation();
  const [hidden, setHidden] = React.useState(() => !!dismissible && dismissedRecently());
  const [steps, setSteps] = React.useState(false);

  if (hidden || platform === "installed" || platform === "unsupported") return null;

  async function install() {
    if (platform === "prompt") {
      const outcome = await prompt();
      if (outcome === "accepted") toast.success(t("install.done"));
      return;
    }
    setSteps(true);
  }

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode */
    }
    setHidden(true);
  }

  return (
    <>
      <Card className={cn("flex items-start gap-4 p-4 sm:items-center sm:p-5", className)}>
        <img src="/icons/icon-192.png" alt="" className="size-12 shrink-0 rounded-[0.8rem]" />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
          <div className="min-w-0">
            <p className="text-[1.0625rem] font-semibold leading-snug">{t("install.title")}</p>
            <p className="text-[0.9375rem] leading-snug text-muted">{t("install.body")}</p>
          </div>
          <Button variant="secondary" className="shrink-0" onClick={install}>
            {platform === "prompt" ? <Download /> : <Smartphone />} {platform === "prompt" ? t("install.install") : t("install.how")}
          </Button>
        </div>
        {dismissible && (
          <button type="button" onClick={dismiss} aria-label={t("install.notNow")} className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-ink sm:mt-0">
            <X className="size-5" strokeWidth={1.75} />
          </button>
        )}
      </Card>
      <InstallSteps open={steps} onOpenChange={setSteps} platform={platform} />
    </>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-ink text-sm font-bold text-bg">{n}</span>
      <p className="pt-0.5 text-[0.9375rem] leading-relaxed">{children}</p>
    </li>
  );
}

function InstallSteps({ open, onOpenChange, platform }: { open: boolean; onOpenChange: (v: boolean) => void; platform: string }) {
  const ios = platform === "ios" || platform === "ios-other-browser";
  const { t } = useTranslation();
  const b = <strong />;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("install.sheetTitle")}
      description={ios ? t("install.iosDesc") : t("install.androidDesc")}
      footer={
        <Button size="lg" className="w-full" onClick={() => onOpenChange(false)}>
          {t("install.gotIt")}
        </Button>
      }
    >
      <ol className="space-y-4">
        {ios ? (
          <>
            <Step n={1}>
              <Trans
                t={t}
                i18nKey={platform === "ios" ? "install.ios1Safari" : "install.ios1Other"}
                components={{ icon: <Share className="mx-0.5 inline size-4 -translate-y-0.5" aria-hidden />, b }}
              />
            </Step>
            <Step n={2}>
              <Trans t={t} i18nKey="install.ios2" components={{ icon: <PlusSquare className="mx-0.5 inline size-4 -translate-y-0.5" aria-hidden />, b }} />
            </Step>
            <Step n={3}>
              <Trans t={t} i18nKey="install.ios3" components={{ b }} />
            </Step>
          </>
        ) : (
          <>
            <Step n={1}>
              <Trans t={t} i18nKey="install.and1" components={{ icon: <MoreVertical className="mx-0.5 inline size-4 -translate-y-0.5" aria-hidden /> }} />
            </Step>
            <Step n={2}>
              <Trans t={t} i18nKey="install.and2" components={{ b }} />
            </Step>
            <Step n={3}>
              {t("install.and3")}
            </Step>
          </>
        )}
      </ol>
    </Sheet>
  );
}
