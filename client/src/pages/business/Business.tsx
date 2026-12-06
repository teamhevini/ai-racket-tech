import * as React from "react";
import { Link } from "wouter";
import { useTranslation, Trans } from "react-i18next";
import type { TFunction } from "i18next";
import { ArrowRight, Check, ChevronDown, Gift, MousePointerClick, ShieldCheck, ShoppingBag, Store, Tags, Wrench } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { BRAND_PLANS, FREE_SHOP_MONTHLY_BOOKINGS, K_ANONYMITY, SAMPLE_PLATFORM_FEE_PCT, SHOP_CLUB, SHOP_PLANS, SPONSORED_MIN_CPC_CENTS } from "@shared/tiers";
import { cn } from "@/lib/utils";
import { BUSINESS_FAQ } from "@shared/business-faq";

const minCpc = `$${(SPONSORED_MIN_CPC_CENTS / 100).toFixed(2)}`;
const stringerShare = 100 - SAMPLE_PLATFORM_FEE_PCT;

const AUDIENCES = [
  { icon: Wrench, key: "stringers" },
  { icon: Tags, key: "companies" },
  { icon: ShoppingBag, key: "retailers" },
  { icon: Store, key: "brands" },
] as const;

/** Plan lines come from shared/tiers (English); this maps each to its translation key. */
const FEATURE_KEYS: Record<string, string> = {
  "Public shop page with online booking": "feat.shopPage",
  [`${FREE_SHOP_MONTHLY_BOOKINGS} app bookings a month, unlimited walk-ins`]: "feat.shopBookings",
  "Job queue with live status for players": "feat.shopQueue",
  "Your own job history per customer racket": "feat.shopHistory",
  "Unlimited app bookings": "feat.shopProUnlimited",
  "Full racket history from every stringer (with the player's consent)": "feat.shopProHistory",
  "Rebook prompts when your customers' strings are due": "feat.shopProRebook",
  "Paid brand sample installs": "feat.shopProSamples",
  "Shop insights: regulars, revenue, top strings": "feat.shopProInsights",
  "Everything in Shop Pro": "feat.clubShopPro",
  "Up to 5 stringers on one queue": "feat.clubShopStringers",
  "Multi-location reporting": "feat.clubShopReports",
  "Priority onboarding": "feat.clubShopOnboarding",
  "Verified brand page": "feat.brandPage",
  "Manage your string catalogue and specs": "feat.brandCatalogue",
  "Sponsored placements, pay per click": "feat.brandSponsored",
  "Campaign reporting": "feat.brandReporting",
  "Everything in Listing": "feat.brandInsightsAll",
  "Demand: how often the AI recommends you vs. the category": "feat.brandDemand",
  "Retention: who re-strings with you and where switchers go": "feat.brandRetention",
  "Ratings by string, level and playstyle": "feat.brandRatings",
  "Pseudonymised and aggregated, never below 5 players per group": "feat.brandPseudo",
  "Everything in Insights": "feat.partnerAll",
  "Sample programmes through partner stringers": "feat.partnerSamples",
  "Sample-to-rebuy tracking": "feat.partnerTracking",
  "Quarterly category report": "feat.partnerReport",
};
const featureText = (f: string, t: TFunction) =>
  FEATURE_KEYS[f] ? t(FEATURE_KEYS[f], { count: FREE_SHOP_MONTHLY_BOOKINGS }) : f;
const cadenceText = (c: string, t: TFunction) => (c === "per month" ? t("common.perMonth") : c === "forever" ? t("common.forever") : c);

export default function Business() {
  const { t } = useTranslation("pricing");
  const { me, signedIn } = useMe();
  const shopHref = signedIn && me.shop ? "/shop" : "/shop/new";
  const brandHref = signedIn && me.brand ? "/brand" : "/brand/new";
  const shopCta = me.shop ? t("biz.shopCtaConsole") : t("biz.shopCta");
  const brandCta = me.brand ? t("biz.brandCtaPortal") : t("biz.brandCta");

  return (
    <div className="pb-16">
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-line bg-ink text-bg">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 size-[28rem] rounded-full border-[40px] border-bg/[0.05]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 left-1/4 size-96 rounded-full bg-ball/10 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 sm:pb-24 sm:pt-20">
          <p className="text-2xs font-semibold uppercase tracking-[0.14em] text-ball">{t("biz.heroEyebrow")}</p>
          <h1 className="display mt-4 max-w-3xl text-[3rem] leading-[0.95] sm:text-7xl lg:text-8xl">
            <Trans t={t} i18nKey="biz.heroTitle" components={{ em: <em className="text-ball" /> }} />
          </h1>
          <p className="mt-6 max-w-xl text-[1.0625rem] leading-relaxed text-bg/75">
            {t("biz.heroBody")}
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" variant="ball">
              <Link href={shopHref}>
                {shopCta} <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="border-bg/25 text-bg hover:border-bg/50 hover:bg-bg/10">
              <Link href={brandHref}>{brandCta}</Link>
            </Button>
          </div>
        </div>
      </section>

      <Page className="pt-12 sm:pt-16">
        {/* Who it's for */}
        <section aria-labelledby="who">
          <p className="eyebrow mb-2">{t("biz.whoEyebrow")}</p>
          <h2 id="who" className="display max-w-2xl text-4xl leading-tight sm:text-5xl">
            {t("biz.whoTitle")}
          </h2>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {AUDIENCES.map((a) => (
              <Card key={a.key} className="flex flex-col p-5">
                <span className="grid size-10 place-items-center rounded-full bg-surface-2">
                  <a.icon className="size-5" />
                </span>
                <h3 className="display mt-4 text-2xl">{t(`biz.audiences.${a.key}.who`)}</h3>
                <p className="mt-1 text-sm text-muted">{t(`biz.audiences.${a.key}.pitch`)}</p>
                <ul className="mt-4 space-y-2 text-sm">
                  {["g1", "g2", "g3", "g4"].map((g) => (
                    <li key={g} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-grass" />
                      {t(`biz.audiences.${a.key}.${g}`)}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </section>

        {/* Integrity promise */}
        <section aria-labelledby="promise" className="mt-16 overflow-hidden rounded-3xl bg-grass-soft p-6 sm:mt-24 sm:p-10">
          <div className="flex items-center gap-2 text-grass">
            <ShieldCheck className="size-5" />
            <p className="text-2xs font-semibold uppercase tracking-[0.14em]">{t("biz.promiseEyebrow")}</p>
          </div>
          <h2 id="promise" className="display mt-3 max-w-2xl text-4xl leading-tight sm:text-5xl">
            {t("biz.promiseTitle")}
          </h2>
          <p className="mt-3 max-w-xl text-[0.9375rem] leading-relaxed text-muted">
            {t("biz.promiseBody")}
          </p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {["p1", "p2", "p3", "p4", "p5", "p6"].map((p) => (
              <li key={p} className="flex gap-3">
                <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-grass text-white">
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
                <span>
                  <span className="block font-semibold">{t(`biz.promises.${p}.title`)}</span>
                  <span className="text-sm text-muted">{t(`biz.promises.${p}.body`, { k: K_ANONYMITY })}</span>
                </span>
              </li>
            ))}
          </ul>
          <Button asChild variant="secondary" className="mt-8">
            <Link href="/how-we-rank">
              {t("biz.readRank")} <ArrowRight />
            </Link>
          </Button>
        </section>

        {/* Pricing */}
        <section aria-labelledby="pricing" className="mt-16 sm:mt-24">
          <p className="eyebrow mb-2">{t("biz.pricingEyebrow")}</p>
          <h2 id="pricing" className="display max-w-2xl text-4xl leading-tight sm:text-5xl">
            {t("biz.pricingTitle")}
          </h2>

          <h3 className="mb-4 mt-10 flex items-center gap-2 text-sm font-semibold text-muted">
            <Wrench className="size-4" /> {t("biz.forStringers")}
          </h3>
          <div className="grid gap-3 md:grid-cols-3">
            {Object.entries(SHOP_PLANS).map(([id, p]) => (
              <PlanCard key={id} plan={p} featured={id === "pro"} cta={shopCta} href={shopHref} />
            ))}
            <PlanCard plan={SHOP_CLUB} cta={t("biz.talkToUs")} href="mailto:partners@10is.app" />
          </div>

          <h3 className="mb-4 mt-12 flex items-center gap-2 text-sm font-semibold text-muted">
            <Tags className="size-4" /> {t("biz.forBrands")}
          </h3>
          <div className="grid gap-3 md:grid-cols-3">
            {Object.entries(BRAND_PLANS).map(([id, p]) => (
              <PlanCard key={id} plan={p} featured={id === "insights"} cta={brandCta} href={brandHref} />
            ))}
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-3">
            <Extra icon={<MousePointerClick />} title={t("biz.extraSponsoredTitle")} body={t("biz.extraSponsoredBody", { cpc: minCpc })} />
            <Extra icon={<ShoppingBag />} title={t("biz.extraRetailersTitle")} body={t("biz.extraRetailersBody")} />
            <Extra icon={<Gift />} title={t("biz.extraSamplesTitle")} body={t("biz.extraSamplesBody", { share: stringerShare })} />
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq" className="mx-auto mt-16 max-w-3xl sm:mt-24">
          <h2 id="faq" className="display text-4xl leading-tight sm:text-5xl">
            {t("biz.faq")}
          </h2>
          <div className="mt-6 divide-y divide-line border-y border-line">
            {BUSINESS_FAQ.map((f) => (
              <FaqItem key={f.q} {...f} />
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="mt-16 rounded-3xl bg-surface p-6 text-center shadow-card ring-1 ring-line/70 sm:mt-24 sm:p-12">
          <h2 className="display mx-auto max-w-xl text-4xl leading-tight sm:text-5xl">{t("biz.finalTitle")}</h2>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href={shopHref}>
                <Wrench /> {shopCta}
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href={brandHref}>
                <Tags /> {brandCta}
              </Link>
            </Button>
          </div>
          <p className="mt-6 text-sm text-muted">
            {t("biz.retailerOther")}{" "}
            <a href="mailto:partners@10is.app" className="font-medium text-ink underline underline-offset-4">
              partners@10is.app
            </a>
          </p>
        </section>
      </Page>
    </div>
  );
}

function PlanCard({
  plan,
  featured,
  cta,
  href,
}: {
  plan: { name: string; price: string; cadence: string; features: readonly string[] };
  featured?: boolean;
  cta: string;
  href: string;
}) {
  const { t } = useTranslation("pricing");
  return (
    <Card className={cn("flex flex-col p-6", featured && "bg-ink text-bg ring-ink")}>
      <div className="flex items-center justify-between">
        <h4 className="text-lg font-semibold">{plan.name}</h4>
        {featured && <Badge tone="ball">{t("common.ourPick")}</Badge>}
      </div>
      <p className="mt-3 flex items-baseline gap-2">
        <span className="display text-5xl">{plan.price}</span>
        <span className={cn("text-sm", featured ? "text-bg/60" : "text-muted")}>{cadenceText(plan.cadence, t)}</span>
      </p>
      <ul className="mt-5 flex-1 space-y-2.5">
        {plan.features.map((f) => (
          <li key={f} className="flex gap-2.5 text-sm">
            <Check className={cn("mt-0.5 size-4 shrink-0", featured ? "text-ball" : "text-grass")} />
            {featureText(f, t)}
          </li>
        ))}
      </ul>
      <Button asChild variant={featured ? "ball" : "outline"} className="mt-6 w-full">
        {href.startsWith("mailto:") ? <a href={href}>{cta}</a> : <Link href={href}>{cta}</Link>}
      </Button>
    </Card>
  );
}

function Extra({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-surface-2/60 p-5">
      <span className="mt-0.5 text-muted [&_svg]:size-5">{icon}</span>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-muted">{body}</p>
      </div>
    </div>
  );
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-4 py-5 text-left text-[1.0625rem] font-semibold"
      >
        {q}
        <ChevronDown className={cn("size-5 shrink-0 text-muted transition-transform duration-300", open && "rotate-180")} />
      </button>
      {open && (
        <p id={id} className="-mt-1 pb-5 text-[0.9375rem] leading-relaxed text-muted">
          {a}
        </p>
      )}
    </div>
  );
}
