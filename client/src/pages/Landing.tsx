import * as React from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { CalendarClock, Gauge, Layers, MapPin, Search } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { DotRing } from "@/components/DotRing";
import { RacketDrawing } from "@/components/RacketDrawing";
import { OpenArrow } from "@/components/motion";
import { ProOffer } from "@/features/ProOffer";
import { RacketSearch } from "@/features/RacketSearch";

const HoloRacket = React.lazy(() => import("@/components/holo/HoloRacket"));
const SPECS = { headSize: 97, pattern: "16x19" };
const BRANDS = ["Wilson", "Babolat", "Head", "Yonex"] as const;

const TOOLS = [
  { k: "find", href: "/stringers", icon: MapPin },
  { k: "when", href: "/tools/restring-frequency", icon: CalendarClock },
  { k: "compare", href: "/rackets/compare", icon: Layers },
  { k: "tension", href: "/tools/string-tension", icon: Gauge },
  { k: "look", href: "/rackets", icon: Search },
  { k: "court", href: "/courts", icon: CourtIcon },
] as const;

/** The front page for someone who isn't signed in: start the string setup right here, then everything else 10IS does. */
export default function Landing() {
  const { t } = useTranslation("home");
  return (
    <Page className="pt-2 sm:pt-6">
      <section className="mx-auto max-w-2xl pt-4 sm:pt-10 sm:text-center">
        <h1 className="display text-balance px-1 text-[2.75rem] leading-[1.03] tracking-[-0.035em] max-[359px]:text-[2.25rem] sm:text-7xl">{t("landing.title")}</h1>
        <p className="mt-3 text-balance px-1 text-[1.1875rem] leading-snug text-muted max-[359px]:text-[1.0625rem] sm:text-xl">{t("landing.heroBody")}</p>
        <StartSetup />
      </section>

      <section aria-labelledby="tools-title" className="mt-12 sm:mt-20">
        <h2 id="tools-title" className="display mb-4 px-1 text-[1.625rem] leading-tight sm:text-4xl">
          {t("landing.toolsTitle")}
        </h2>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {TOOLS.map(({ k, href, icon: Icon }) => (
            <li key={k} className="grid">
              <Link href={href} className="lift flex min-h-[8.25rem] flex-col justify-between gap-4 rounded-3xl bg-surface p-4 lg:p-6">
                <span className="flex items-start justify-between">
                  <Icon className="size-6" strokeWidth={1.75} aria-hidden />
                  <OpenArrow className="text-muted" />
                </span>
                <span>
                  <span className="block text-[1.0625rem] font-semibold leading-snug">{t(`landing.tool.${k}`)}</span>
                  <span className="block text-[0.9375rem] leading-snug text-muted">{t(`landing.tool.${k}Note`)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12 grid items-center gap-3 overflow-hidden rounded-3xl bg-surface p-5 sm:mt-20 sm:p-8 lg:grid-cols-2 lg:gap-12">
        <div className="order-2 lg:order-none">
          <h2 className="display text-[1.625rem] leading-tight sm:text-4xl">{t("landing.saveTitle")}</h2>
          <p className="mt-2 max-w-md text-[1.0625rem] leading-snug text-muted">{t("landing.saveBody")}</p>
          <Button asChild size="lg" variant="ink" className="mt-6 w-full sm:w-auto">
            <Link href="/signup">{t("landing.join")}</Link>
          </Button>
        </div>
        <div className="relative mx-auto w-full max-w-[21rem] lg:max-w-[24rem]">
          <DotRing days={4} dot={7} className="w-full">
            <React.Suspense fallback={<RacketDrawing className="h-[74%]" />}>
              <HoloRacket compact showLabels={false} showHint={false} className="h-[92%] w-[80%]" specs={SPECS} />
            </React.Suspense>
          </DotRing>
          <p className="absolute bottom-0 right-0 rounded-2xl bg-bg px-4 py-3">
            <span className="block text-sm text-muted">{t("next.label")}</span>
            <span className="display text-2xl leading-none">{t("landing.days", { count: 4 })}</span>
          </p>
        </div>
      </section>

      <ProOffer className="mt-3" />

      <Link href="/shop/new" className="lift mt-3 flex items-center justify-between gap-4 rounded-3xl bg-surface p-5 sm:p-8">
        <span>
          <span className="block text-[1.0625rem] font-semibold leading-snug">{t("landing.stringersTitle")}</span>
          <span className="block text-[0.9375rem] leading-snug text-muted">{t("landing.stringersBody")}</span>
        </span>
        <OpenArrow className="shrink-0 text-muted" />
      </Link>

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

/** The first setup question, answered on the front page. Picking a racket goes straight to the second one. */
function StartSetup() {
  const { t } = useTranslation("home");
  const [, navigate] = useLocation();
  const [query, setQuery] = React.useState("");
  const start = () => navigate(query.trim() ? `/setup?q=${encodeURIComponent(query.trim())}` : "/setup");
  return (
    <div className="mt-7 rounded-3xl bg-surface p-4 text-left sm:mt-10 sm:p-6">
      <p className="mb-3 px-1 text-[1.0625rem] font-semibold">{t("landing.ask")}</p>
      <RacketSearch query={query} onQuery={setQuery} brands={BRANDS} inputClassName="bg-surface-2" onEnter={start} onPick={(r) => navigate(`/setup?racketId=${r.id}&start=2`)} />
      <Button size="lg" className="mt-4 w-full" onClick={start}>
        {t("landing.cta")}
      </Button>
      <Link href="/setup?unknown=1&start=2" className="mt-1 flex min-h-11 items-center justify-center text-[0.9375rem] font-medium text-muted underline-offset-4 hover:text-ink hover:underline">
        {t("racket.unknown", { ns: "setup" })}
      </Link>
    </div>
  );
}

function CourtIcon({ className, strokeWidth = 1.75 }: { className?: string; strokeWidth?: number | string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" className={className} aria-hidden>
      <path d="M3 5h18v14H3zM3 8h18M3 16h18M8 8v8M16 8v8M8 12h8M12 5v14" />
    </svg>
  );
}
