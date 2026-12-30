import * as React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/surface";
import { SolutionOne } from "@/components/solution-one/SolutionOne";
import type { Grip } from "@/components/solution-one/art";
import { COMPANY_URL } from "@shared/contact";

/**
 * The top of the front page. 10IS is a tool first, so the headline and the one red button are the string finder;
 * our own racket is there to catch the eye and to play with, and its pre-order comes second.
 * The racket is a brand showcase only: nothing here touches how rackets or strings are ranked or recommended.
 * The pre-order link goes to the shop's front door. Until the shop opens that is the "Opening soon" page with the
 * sign-up; there is no Solution 1 page on hevini.com yet.
 */
export function SolutionHero({ onFind }: { onFind: () => void }) {
  const { t } = useTranslation("home");
  const [grip, setGrip] = React.useState<Grip>("white");
  return (
    <section
      aria-labelledby="front-title"
      className="grid text-center sm:pt-4 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:grid-rows-[1fr_auto_auto_1fr] lg:gap-x-8 lg:pt-0 lg:text-left"
    >
      <h1
        id="front-title"
        className="display text-balance text-[2.125rem] leading-[1.05] tracking-[-0.035em] max-[359px]:text-[1.75rem] sm:text-6xl lg:row-start-2 lg:text-[4.25rem] xl:text-7xl"
      >
        {t("landing.title")}
      </h1>

      <p className="mt-2 text-[1.0625rem] leading-snug text-muted lg:hidden">{t("landing.heroShort")}</p>

      <div className="mt-3 sm:mt-6 lg:col-start-2 lg:row-span-4 lg:row-start-1 lg:mt-0 lg:text-center">
        <p className="text-[0.8125rem] font-medium text-muted sm:text-[0.9375rem]">{t("solution.label")}</p>
        <SolutionOne
          grip={grip}
          zoomButton
          eager
          className="-mx-4 mt-2 h-[clamp(12.5rem,calc(100svh-34rem),34rem)] max-sm:[@media(max-height:600px)]:h-40 sm:mx-0 sm:h-[clamp(22rem,calc(100svh-34rem),40rem)] lg:h-[clamp(24rem,calc(100svh-14.5rem),46rem)]"
        />
        <Segmented<Grip>
          className="mx-auto mt-2 w-fit"
          value={grip}
          onChange={setGrip}
          label={t("solution.choose")}
          options={[
            { value: "white", label: t("solution.white") },
            { value: "leather", label: t("solution.leather") },
          ]}
        />
        <p className="mt-3 hidden text-[0.8125rem] text-muted lg:[@media(hover:hover)]:block">{t("solution.leadMouse")}</p>
      </div>

      <div className="lg:row-start-3">
        <p className="mt-5 hidden max-w-lg text-xl leading-snug text-muted lg:block">{t("landing.heroBody")}</p>
        <div className="mx-auto mt-6 flex max-w-md flex-col gap-2.5 sm:mt-6 sm:max-w-none sm:flex-row sm:justify-center sm:gap-3 lg:mt-8 lg:justify-start">
          <Button size="lg" onClick={onFind}>
            {t("landing.cta")}
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={COMPANY_URL} target="_blank" rel="noopener" aria-describedby="preorder-note">
              {t("solution.preorder")}
              <span className="sr-only">({t("solution.newTab")})</span>
            </a>
          </Button>
        </div>
        <p id="preorder-note" className="mt-2 text-[0.8125rem] text-muted sm:mt-3 sm:text-[0.9375rem]">
          {t("solution.preorderNote")}
        </p>
      </div>
    </section>
  );
}
