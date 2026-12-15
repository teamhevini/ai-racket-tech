import * as React from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { DotRing } from "@/components/DotRing";
import { RacketDrawing } from "@/components/RacketDrawing";
import { Rows, CheckRow, Ticks } from "@/components/ui/rows";
import { Bars } from "@/features/home/StringLife";
import { PLANS, MEMBER_PERK_SHORT } from "@shared/tiers";
import { cn } from "@/lib/utils";

const HoloRacket = React.lazy(() => import("@/components/holo/HoloRacket"));
const SPECS = { headSize: 97, pattern: "16x19" };

/** Example numbers for the last step: days each set of strings lasted. */
const EXAMPLE_SETS = [
  { from: Date.UTC(2026, 5, 3, 12), days: 38 },
  { from: Date.UTC(2026, 6, 11, 12), days: 52 },
  { from: Date.UTC(2026, 8, 1, 12), days: 45 },
  { from: Date.UTC(2026, 9, 16, 12), days: 61 },
];

/** The front page for someone who isn't signed in. */
export default function Landing() {
  const { t } = useTranslation("home");
  return (
    <Page className="pt-2 sm:pt-6">
      <section className="grid overflow-hidden rounded-3xl bg-ball text-ball-ink lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div className="p-5 pb-0 sm:p-10 sm:pb-0 lg:p-14 lg:pr-0">
          <h1 className="display text-[3rem] leading-none sm:text-7xl lg:text-[5.25rem]">{t("landing.title")}</h1>
          <p className="mt-4 max-w-md text-[1.0625rem] text-ball-muted sm:text-lg">{t("landing.heroBody")}</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg" variant="slab">
              <Link href="/setup">{t("landing.cta")}</Link>
            </Button>
            <Button asChild size="lg" variant="onlime">
              <Link href="/stringers">{t("landing.near")}</Link>
            </Button>
          </div>
          <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-[0.9375rem]">
            {["check1", "check2", "check3"].map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <Check className="size-4" aria-hidden /> {t(`landing.${k}`)}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative mx-auto w-full max-w-[27rem] p-6 sm:p-10">
          <DotRing days={4} dot={9} className="w-full">
            <React.Suspense fallback={<RacketDrawing className="h-[74%]" />}>
              <HoloRacket compact showLabels={false} showHint={false} className="h-[92%] w-[80%]" specs={SPECS} />
            </React.Suspense>
          </DotRing>
          <p className="absolute bottom-6 right-5 rounded-2xl bg-ball-ink px-4 py-2.5 text-[#F0EFE8] sm:bottom-10 sm:right-8">
            <span className="block text-sm">{t("next.label")}</span>
            <span className="display text-[1.75rem] leading-none">{t("landing.days", { count: 4 })}</span>
          </p>
        </div>
      </section>

      <h2 className="display mb-4 mt-12 px-1 text-[2.25rem] leading-tight sm:text-5xl">{t("landing.howTitle")}</h2>
      <ol className="grid gap-3 lg:grid-cols-3">
        <Step title={t("landing.step1Title")} body={t("landing.step1Body")}>
          <div aria-hidden className="space-y-1.5">
            {["injury.none", "injury.elbow", "injury.shoulder"].map((k, i) => (
              <p key={k} className={cn("flex h-11 items-center justify-between rounded-full px-4 text-[0.9375rem] font-medium", i === 1 ? "bg-ball text-ball-ink" : "bg-surface-2")}>
                {t(k, { ns: "setup" })} {i === 1 && <Check className="size-4" />}
              </p>
            ))}
          </div>
        </Step>
        <Step title={t("landing.step2Title")} body={t("landing.step2Body")}>
          <ul aria-hidden className="divide-y divide-line">
            {["Baseline Strings", "Deuce Stringing", "Net and Frame"].map((n, i) => (
              <li key={n} className="flex h-[3.25rem] items-center gap-3 text-[0.9375rem]">
                <span className={cn("grid size-8 place-items-center rounded-full", i ? "bg-surface-2" : "bg-ball text-ball-ink")}>{i + 1}</span>
                <span className="flex-1 font-medium">{n}</span>
                <span className="text-muted">{t(`landing.far${i + 1}`)}</span>
              </li>
            ))}
          </ul>
        </Step>
        <Step title={t("landing.step3Title")} body={t("landing.step3Body")} sun>
          <Bars sets={EXAMPLE_SETS} />
        </Step>
      </ol>
      <p className="mt-2 px-1 text-sm text-muted">{t("landing.examples")}</p>

      <div className="mt-12 grid gap-x-8 gap-y-10 lg:grid-cols-2">
        <section>
          <h2 className="display mb-3 px-1 text-3xl leading-tight sm:text-4xl">{t("landing.keepTitle")}</h2>
          <Rows>
            {["keep1", "keep2", "keep3", "keep4"].map((k) => (
              <CheckRow key={k} title={t(`landing.${k}`)} body={t(`landing.${k}Body`)} />
            ))}
          </Rows>
        </section>
        <section className="flex flex-col rounded-3xl bg-surface p-5 sm:p-8">
          <h2 className="display text-3xl leading-tight sm:text-4xl">{t("landing.pricingTitle")}</h2>
          <p className="mb-4 mt-2 text-[0.9375rem] text-muted">{t("landing.pricingBody", { pro: PLANS.pro.annualPrice, perks: MEMBER_PERK_SHORT, club: PLANS.club.annualPrice })}</p>
          <Ticks items={PLANS.pro.features as unknown as string[]} />
          <div className="mt-6 flex flex-col gap-2 sm:flex-row lg:mt-auto lg:pt-6">
            <Button asChild size="lg">
              <Link href="/signup">{t("landing.join")}</Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/pricing">{t("landing.compare")}</Link>
            </Button>
          </div>
        </section>
      </div>

      <section className="mt-3 flex flex-col gap-5 rounded-3xl bg-surface p-5 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-xl">
          <h2 className="display text-3xl leading-tight sm:text-4xl">{t("landing.stringersTitle")}</h2>
          <p className="mt-2 text-[0.9375rem] text-muted">{t("landing.stringersBody")}</p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <Button asChild size="lg" variant="ink">
            <Link href="/shop/new">{t("landing.openYourShop")}</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/business">{t("landing.shopsHow")}</Link>
          </Button>
        </div>
      </section>

      {/* The footer is hidden on phones, so its links are here. */}
      <nav aria-label={t("landing.aboutNav")} className="mt-8 flex flex-wrap justify-center gap-x-5 text-sm text-muted md:hidden">
        {(["about", "pricing", "business", "contact", "privacy", "terms"] as const).map((k) => (
          <Link key={k} href={`/${k}`} className="inline-flex min-h-11 items-center hover:text-ink">
            {t(`footer.${k}`, { ns: "common" })}
          </Link>
        ))}
      </nav>
      <p className="mt-2 text-center text-sm text-muted md:hidden">{t("footer.by", { ns: "common" })}</p>
    </Page>
  );
}

function Step({ title, body, sun, children }: { title: string; body: string; sun?: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex flex-col justify-between gap-6 rounded-3xl p-5 lg:min-h-[22rem] lg:p-6", sun ? "bg-sun text-ball-ink" : "bg-surface")}>
      <div>
        <h3 className="display text-[1.75rem] leading-tight">{title}</h3>
        <p className={cn("mt-1.5 text-[0.9375rem]", sun ? "text-sun-muted" : "text-muted")}>{body}</p>
      </div>
      {children}
    </li>
  );
}
