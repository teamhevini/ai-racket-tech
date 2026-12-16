import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Gift, MousePointerClick, Package, ShoppingBag, Store, Tags } from "lucide-react";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { CheckRow, MoreRow, Rows, Ticks } from "@/components/ui/rows";
import { useMe } from "@/hooks/use-me";
import { BRAND_PLANS, K_ANONYMITY, SAMPLE_PLATFORM_FEE_PCT, SHOP_CLUB, SHOP_PLANS, SPONSORED_MIN_CPC_CENTS } from "@shared/tiers";
import { BUSINESS_FAQ_ITEMS } from "@shared/business-faq";
import { planFeatureText } from "@/pages/Pricing";
import type { PlanFeatureKey } from "@shared/tiers";

const minCpc = `$${(SPONSORED_MIN_CPC_CENTS / 100).toFixed(2)}`;
const stringerShare = 100 - SAMPLE_PLATFORM_FEE_PCT;

const AUDIENCES = [
  { icon: Store, key: "stringers" },
  { icon: Tags, key: "companies" },
  { icon: ShoppingBag, key: "retailers" },
  { icon: Package, key: "brands" },
] as const;

const cadenceText = (c: string, t: TFunction) => (c === "per month" ? t("common.perMonth") : c === "forever" ? t("common.forever") : c);

export default function Business() {
  const { t } = useTranslation("pricing");
  const { me, signedIn } = useMe();
  const shopHref = signedIn && me.shop ? "/shop" : "/shop/new";
  const brandHref = signedIn && me.brand ? "/brand" : "/brand/new";
  const shopCta = me.shop ? t("biz.shopCtaConsole") : t("biz.shopCta");
  const brandCta = me.brand ? t("biz.brandCtaPortal") : t("biz.brandCta");

  return (
    <Page className="pt-2 sm:pt-6">
      <section className="grid items-center gap-8 rounded-3xl bg-ball p-5 text-ball-ink sm:p-10 lg:grid-cols-[1.3fr_1fr] lg:p-14">
        <div>
          <h1 className="display text-[2.75rem] leading-[1.02] sm:text-6xl lg:text-7xl">{t("biz.heroTitle")}</h1>
          <p className="mt-4 max-w-lg text-[1.0625rem] text-ball-muted sm:text-lg">{t("biz.heroBody")}</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg" variant="ink">
              <Link href={shopHref}>{shopCta}</Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href={brandHref}>{brandCta}</Link>
            </Button>
          </div>
        </div>
        <ShopToday />
      </section>

      <div className="mt-12 grid gap-x-8 gap-y-12 lg:grid-cols-2">
        <section aria-labelledby="who">
          <Heading id="who" title={t("biz.whoTitle")} note={t("biz.whoNote")} />
          <Rows>
            {AUDIENCES.map((a) => {
              const shop = a.key === "stringers";
              return (
                <MoreRow key={a.key} icon={<a.icon strokeWidth={1.75} />} title={t(`biz.audiences.${a.key}.who`)} note={t(`biz.audiences.${a.key}.pitch`)}>
                  <Ticks items={["g1", "g2", "g3", "g4"].map((g) => t(`biz.audiences.${a.key}.${g}`))} />
                  <Button asChild variant="secondary" className="mt-4">
                    <Link href={shop ? shopHref : brandHref}>{shop ? shopCta : brandCta}</Link>
                  </Button>
                </MoreRow>
              );
            })}
          </Rows>
        </section>

        <section aria-labelledby="promise">
          <Heading id="promise" title={t("biz.promiseTitle")} note={t("biz.promiseBody")} />
          <Rows>
            {["p1", "p2", "p3", "p4", "p5", "p6"].map((p) => (
              <CheckRow key={p} title={t(`biz.promises.${p}.title`)} body={t(`biz.promises.${p}.body`, { k: K_ANONYMITY })} />
            ))}
          </Rows>
          <Link href="/how-we-rank" className="mt-2 inline-flex min-h-11 items-center px-1 text-[0.9375rem] font-medium underline underline-offset-4">
            {t("biz.readRank")}
          </Link>
        </section>

        <section aria-labelledby="prices">
          <Heading id="prices" title={t("biz.forStringers")} note={t("biz.forStringersNote")} />
          <Rows>
            <PlanRow plan={SHOP_PLANS.free} lead="shopBookings" cta={shopCta} href={shopHref} />
            <PlanRow plan={SHOP_PLANS.pro} lead="shopProUnlimited" cta={shopCta} href={shopHref} />
            <PlanRow plan={SHOP_CLUB} lead="clubShopStringers" cta={t("biz.talkToUs")} href="/contact?type=stringer&need=more_bookings" />
          </Rows>
        </section>

        <section aria-labelledby="brand-prices">
          <Heading id="brand-prices" title={t("biz.forBrands")} note={t("biz.forBrandsNote")} />
          <Rows>
            <PlanRow plan={BRAND_PLANS.free} lead="brandPage" cta={brandCta} href={brandHref} />
            <PlanRow plan={BRAND_PLANS.insights} lead="brandDemand" cta={brandCta} href={brandHref} />
            <PlanRow plan={BRAND_PLANS.partner} lead="partnerSamples" cta={brandCta} href={brandHref} />
          </Rows>
        </section>

        <section aria-labelledby="extras">
          <Heading id="extras" title={t("biz.extras")} note={t("biz.extrasNote")} />
          <Rows>
            <Extra icon={<MousePointerClick strokeWidth={1.75} />} title={t("biz.extraSponsoredTitle")} body={t("biz.extraSponsoredBody", { cpc: minCpc })} />
            <Extra icon={<ShoppingBag strokeWidth={1.75} />} title={t("biz.extraRetailersTitle")} body={t("biz.extraRetailersBody")} />
            <Extra icon={<Gift strokeWidth={1.75} />} title={t("biz.extraSamplesTitle")} body={t("biz.extraSamplesBody", { share: stringerShare })} />
          </Rows>
        </section>

        <section aria-labelledby="faq">
          <Heading id="faq" title={t("biz.faq")} />
          <Rows>
            {BUSINESS_FAQ_ITEMS.map((f) => (
              // English comes from shared/business-faq (word-for-word the FAQ in the page's structured data); other languages from pricing.json.
              <MoreRow key={f.id} title={t(`biz.faqItems.${f.id}.q`, { defaultValue: f.q })}>
                <p className="text-[0.9375rem] leading-relaxed text-muted">{t(`biz.faqItems.${f.id}.a`, { defaultValue: f.a, k: K_ANONYMITY, share: stringerShare })}</p>
              </MoreRow>
            ))}
          </Rows>
        </section>
      </div>

      <section className="mt-12 flex flex-col gap-5 rounded-3xl bg-surface p-5 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="display text-3xl leading-tight sm:text-4xl">{t("biz.finalTitle")}</h2>
          <p className="mt-1 text-[0.9375rem] text-muted">{t("biz.finalBody")}</p>
        </div>
        <Button asChild size="lg" className="shrink-0">
          <Link href="/contact">{t("biz.tellUs")}</Link>
        </Button>
      </section>
    </Page>
  );
}

function Heading({ id, title, note }: { id: string; title: string; note?: string }) {
  return (
    <div className="mb-3 px-1">
      <h2 id={id} className="display text-3xl leading-tight sm:text-4xl">
        {title}
      </h2>
      {note && <p className="mt-1 text-[0.9375rem] text-muted">{note}</p>}
    </div>
  );
}

/** What a stringer sees in the morning. Made-up jobs, labeled as an example. */
function ShopToday() {
  const { t } = useTranslation("pricing");
  return (
    <figure className="hidden rounded-3xl bg-ball-ink p-5 text-[#F0EFE8] lg:block">
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="display text-2xl">{t("biz.today")}</span>
        <span className="text-sm text-[#B9BEA8]">{t("biz.example")}</span>
      </figcaption>
      <ul className="mt-3 divide-y divide-white/15">
        {[
          ["Alex", "Babolat Pure Aero, 52 lb", "biz.todayReady"],
          ["Jordan", "Wilson Blade 98, 50 lb", "biz.todayNow"],
          ["Sam", "Head Speed MP, 54 lb", "biz.todayDrop"],
        ].map(([who, what, k]) => (
          <li key={who} className="flex items-center justify-between gap-3 py-2.5 text-[0.9375rem]">
            <span>
              <span className="block font-medium">{who}</span>
              <span className="block text-sm text-[#B9BEA8]">{what}</span>
            </span>
            <span>{t(k)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function PlanRow({
  plan,
  lead,
  cta,
  href,
}: {
  plan: { name: string; price: string; cadence: string; featureKeys: readonly PlanFeatureKey[] };
  /** The one line shown before the row is opened. */
  lead: PlanFeatureKey;
  cta: string;
  href: string;
}) {
  const { t } = useTranslation("pricing");
  return (
    <MoreRow
      title={plan.name}
      note={planFeatureText(lead, t)}
      end={
        <span className="shrink-0 text-right">
          <span className="display block text-[1.875rem] leading-none">{plan.price}</span>
          <span className="text-sm text-muted">{cadenceText(plan.cadence, t)}</span>
        </span>
      }
    >
      <Ticks items={plan.featureKeys.map((k) => planFeatureText(k, t))} />
      <Button asChild variant="secondary" className="mt-4">
        <Link href={href}>{cta}</Link>
      </Button>
    </MoreRow>
  );
}

function Extra({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <li className="flex gap-3.5 px-4 py-3.5 sm:px-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2 [&_svg]:size-5">{icon}</span>
      <span>
        <span className="block text-[1.0625rem] font-medium leading-snug">{title}</span>
        <span className="block text-[0.9375rem] leading-snug text-muted">{body}</span>
      </span>
    </li>
  );
}
