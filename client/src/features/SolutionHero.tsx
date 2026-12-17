import * as React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/surface";
import { SolutionOne } from "@/components/solution-one/SolutionOne";
import type { Grip } from "@/components/solution-one/art";
import { COMPANY_URL } from "@shared/contact";

/**
 * Our own racket, first thing on the front page. A brand showcase only: nothing here touches how rackets or
 * strings are ranked or recommended.
 * The link goes to the shop's front door. Until the shop opens that is the "Opening soon" page with the sign-up;
 * there is no Solution 1 page on hevini.com yet.
 */
export function SolutionHero() {
  const { t } = useTranslation("home");
  const [grip, setGrip] = React.useState<Grip>("white");
  return (
    <section
      aria-labelledby="solution-title"
      className="grid pt-2 text-center sm:pt-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[1fr_auto_auto_1fr] lg:gap-x-8 lg:pt-0 lg:text-left"
    >
      <div className="lg:row-start-2">
        <p className="text-[1.0625rem] text-muted sm:text-xl">{t("solution.by")}</p>
        <h2 id="solution-title" className="display mt-0.5 text-[2.75rem] leading-[1.03] tracking-[-0.035em] sm:text-7xl lg:text-8xl">
          {t("solution.name")}
        </h2>
      </div>
      <SolutionOne
        grip={grip}
        zoomButton
        eager
        className="-mx-4 mt-3 h-[clamp(17rem,calc(100svh-26rem),34rem)] sm:mx-0 [@media(max-width:639px)_and_(max-height:720px)]:h-[clamp(17rem,calc(100svh-23.5rem),34rem)] sm:h-[clamp(24rem,calc(100svh-26rem),44rem)] lg:col-start-2 lg:row-span-4 lg:row-start-1 lg:h-[clamp(28rem,calc(100svh-9rem),50rem)]"
      />
      <div className="lg:row-start-3 lg:mt-3">
        <p className="mt-3 text-[0.9375rem] text-muted [@media(max-width:639px)_and_(max-height:720px)]:hidden lg:mt-0 lg:text-xl">
          <span className="[@media(hover:hover)]:hidden">{t("solution.lead")}</span>
          <span className="hidden [@media(hover:hover)]:inline">{t("solution.leadMouse")}</span>
        </p>
        <div className="mx-auto mt-4 flex max-w-md flex-col gap-3 sm:max-w-none sm:flex-row sm:flex-wrap sm:justify-center lg:mt-8 lg:justify-start">
          <Segmented<Grip>
            value={grip}
            onChange={setGrip}
            label={t("solution.choose")}
            options={[
              { value: "white", label: t("solution.white") },
              { value: "leather", label: t("solution.leather") },
            ]}
          />
          <Button asChild size="lg" variant="ink">
            <a href={COMPANY_URL} target="_blank" rel="noopener">
              {t("solution.preorder")}
              <span className="sr-only">({t("solution.newTab")})</span>
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}
