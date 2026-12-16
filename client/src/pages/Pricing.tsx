import * as React from "react";
import { Link, useLocation } from "wouter";
import { Check, RefreshCw, ShieldCheck, Tag } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation, Trans } from "react-i18next";
import type { TFunction } from "i18next";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import { useCountry } from "@/hooks/use-country";
import {
  PLANS,
  LIFETIME,
  lifetimeOnSale,
  planPrice,
  perkPaymentsNeeded,
  FREE_RACKET_LIMIT,
  FREE_HISTORY_LIMIT,
  FREE_STRINGER_RESULTS,
  HEVINI_PERK,
  type BillingInterval,
  type PlanFeatureKey,
} from "@shared/tiers";
import { buyPath, perkShort, planFeatureText, readBuy, type Buyable } from "@/features/plans";
import { WaitDots } from "@/components/DotRing";
import { ShimmerText } from "@/components/motion";
import { Segmented } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import { usePageRestored } from "@/hooks/use-page-restored";

type PlanId = "free" | "pro" | "club";

type Feature = { text: string; kind?: "member" | "welcome" };

const welcomeShort = (t: TFunction) => t("perk.welcome", { amount: HEVINI_PERK.welcome.amount, shop: HEVINI_PERK.shopName, min: HEVINI_PERK.welcome.minOrder });

const feature = (key: PlanFeatureKey, t: TFunction): Feature => (key === "perk" ? { text: perkShort(t), kind: "member" } : { text: planFeatureText(key, t) });

const cadenceText = (c: string, t: TFunction) => (c === "per month" ? t("common.perMonth") : c === "per year" ? t("common.perYear") : c === "forever" ? t("common.forever") : c);

/** The Hevini lines get their own look in the feature lists: it's the part of Pro that pays for itself. */
const isPerk = (f: Feature) => f.kind !== undefined;

/** How many $100+ hevini.com orders a year cover a plan. */
const ordersToCover = (cents: number) => Math.ceil(cents / (HEVINI_PERK.member.amount * 100));

export default function Pricing() {
  const { t } = useTranslation("pricing");
  const { country } = useCountry();
  const { me, signedIn, loading: loadingMe } = useMe();
  const [, navigate] = useLocation();
  const [loading, setLoading] = React.useState<PlanId | "lifetime" | null>(null);
  const [interval, setInterval] = React.useState<BillingInterval>(() => readBuy(window.location.search)?.interval ?? "year");
  const tier = signedIn ? me.tier : null;
  const hevini = useQuery<{ open: boolean }>({ queryKey: ["/api/hevini"] });
  const heviniClosed = hevini.data?.open === false;

  const here = React.useRef(true);
  React.useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  usePageRestored(() => {
    setLoading(null);
    setBuying(false);
  });

  async function checkout(plan: Buyable) {
    if (!signedIn) return navigate(`/signup?next=${encodeURIComponent(buyPath(plan, interval))}`);
    setLoading(plan);
    try {
      const { url } = await api<{ url: string }>("POST", `/api/checkout/${plan}${plan === "lifetime" ? "" : `?interval=${interval}`}`);
      if (here.current) window.location.href = url; // they may have moved on while it loaded
    } catch (err) {
      if (!here.current) return;
      toast.error(err instanceof Error ? err.message : t("page.checkoutError"));
      setLoading(null);
      setBuying(false);
    }
  }

  // Someone who chose a plan before signing up goes on to payment once, as soon as they're in.
  const wanted = React.useRef(readBuy(window.location.search));
  const [buying, setBuying] = React.useState(() => wanted.current !== null);
  React.useEffect(() => {
    if (loadingMe || !wanted.current) return;
    const { plan } = wanted.current;
    const has = me.tier === "club" || (me.tier === "pro" && plan !== "club");
    if (!signedIn || has || (plan === "lifetime" && !lifetimeOnSale())) return setBuying(false);
    wanted.current = null;
    // Coming back from the payment page must show the plans, not send them to pay again.
    window.history.replaceState(null, "", "/pricing");
    void checkout(plan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingMe, signedIn]);

  if (buying)
    return (
      <Page className="grid min-h-[70dvh] place-items-center">
        <div className="text-center" role="status">
          <WaitDots />
          <p className="mt-6 text-[1.0625rem]">
            <ShimmerText>{t("offer.opening")}</ShimmerText>
          </p>
        </div>
      </Page>
    );

  const proPrice = planPrice("pro", interval);
  const clubPrice = planPrice("club", interval);
  const plans: Array<{ id: PlanId; name: string; price: string; cadence: string; features: Feature[]; pitch: string }> = [
    {
      id: "free",
      name: t("page.free"),
      price: "$0",
      cadence: t("common.forever"),
      features: [
        { text: t("page.freeFeatures.rackets", { count: FREE_RACKET_LIMIT }) },
        { text: t("page.freeFeatures.reminders") },
        { text: t("page.freeFeatures.ai") },
        { text: t("page.freeFeatures.catalog") },
        { text: t("page.freeFeatures.history", { count: FREE_HISTORY_LIMIT }) },
        { text: t("page.freeFeatures.stringers", { count: FREE_STRINGER_RESULTS }) },
        { text: t("page.freeFeatures.welcome", { perk: welcomeShort(t) }), kind: "welcome" },
      ],
      pitch: t("page.freePitch", { count: FREE_RACKET_LIMIT }),
    },
    { id: "pro", name: PLANS.pro.name, price: proPrice.label, cadence: cadenceText(proPrice.cadence, t), features: PLANS.pro.featureKeys.map((k) => feature(k, t)), pitch: interval === "year" ? t("page.proPitchYear") : t("page.proPitchMonth") },
    { id: "club", name: PLANS.club.name, price: clubPrice.label, cadence: cadenceText(clubPrice.cadence, t), features: PLANS.club.featureKeys.map((k) => feature(k, t)), pitch: t("page.clubPitch") },
  ];

  const isCurrent = (id: PlanId) => tier === id;
  const covered = (id: PlanId) => tier === "club" ? id !== "club" : tier === "pro" ? id === "free" : false;

  // One accent button: our pick, or the next plan up for someone who already has it.
  const accent: PlanId = tier === "pro" ? "club" : "pro";

  return (
    <Page>
      <PageHeader
        eyebrow={t("page.eyebrow")}
        title={<Trans t={t} i18nKey="page.title" components={{ em: <em /> }} />}
        description={t("page.description", { count: FREE_RACKET_LIMIT })}
      />
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented
          label={t("page.billing")}
          value={interval}
          onChange={setInterval}
          options={[
            { value: "year", label: t("page.yearly") },
            { value: "month", label: t("page.monthly") },
          ]}
        />
        <span className="text-[0.9375rem] text-muted">{t("page.saves")}</span>
        <a href="#hevini-perk" className="inline-flex min-h-11 items-center gap-2 text-[0.9375rem] font-medium leading-snug underline-offset-4 hover:underline">
          <Tag className="size-4 shrink-0" strokeWidth={1.75} aria-hidden /> {t("page.perkChip", { perk: perkShort(t) })}
        </a>
      </div>
      <div className="grid items-stretch gap-3 md:grid-cols-3">
        {plans.map((p) => {
          const featured = p.id === "pro";
          return (
            <Card
              key={p.id}
              className={cn(
                "relative flex flex-col p-6",
                featured && "md:-my-3 md:py-9",
              )}
            >
              <div className="flex items-center justify-between">
                <h2 className="display text-[1.375rem] leading-tight">{p.name}</h2>
                {isCurrent(p.id) ? (
                  <span className="text-[0.9375rem] font-medium">{t("page.yourPlan")}</span>
                ) : featured ? (
                  <span className="rounded-lg bg-ink px-2 py-1 text-[0.8125rem] font-semibold leading-none text-bg">{t("common.ourPick")}</span>
                ) : null}
              </div>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="display text-[3.5rem] leading-none tabular">{p.price}</span>
                <span className="text-[0.9375rem] text-muted">{p.cadence}</span>
              </p>
              <p className="mt-3 text-[0.9375rem] leading-snug text-muted">{p.pitch}</p>
              <ul className="mt-6 flex-1 space-y-2.5 text-[0.9375rem] leading-snug">
                {p.features.map((f) =>
                  isPerk(f) ? (
                    <li
                      key={f.text}
                      className="flex gap-3 font-semibold"
                    >
                      <Tag className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                      <span>{f.kind === "member" ? t("page.memberPrice", { perk: f.text }) : f.text}</span>
                    </li>
                  ) : (
                    <li key={f.text} className="flex gap-3">
                      <Check className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      {f.text}
                    </li>
                  ),
                )}
              </ul>
              <div className="mt-8">
                {p.id === "free" ? (
                  signedIn ? (
                    <Button asChild variant="secondary" size="lg" className="w-full">
                      <Link href="/bag">{isCurrent("free") ? t("page.goToBag") : t("page.included")}</Link>
                    </Button>
                  ) : (
                    <Button asChild variant="secondary" size="lg" className="w-full">
                      <Link href="/signup">{t("page.joinFree")}</Link>
                    </Button>
                  )
                ) : isCurrent(p.id) || covered(p.id) ? (
                  <Button disabled variant="secondary" size="lg" className="w-full">
                    {isCurrent(p.id) ? t("page.currentPlan") : t("page.includedInPlan")}
                  </Button>
                ) : (
                  <Button
                    variant={p.id === accent ? "primary" : "secondary"}
                    className="w-full"
                    size="lg"
                    loading={loading === p.id}
                    onClick={() => checkout(p.id as "pro" | "club")}
                  >
                    {signedIn ? t("page.get", { name: p.name }) : t("page.signUpFor", { name: p.name })}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      {country !== "US" && <p className="mt-4 text-center text-sm text-muted">{t("page.usd")}</p>}
      <HeviniPerk closed={heviniClosed} />

      {tier !== "pro" && tier !== "club" && lifetimeOnSale() && (
        <Card className="mt-6 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-[1.0625rem] font-semibold">{t("page.lifetimeTitle", { name: LIFETIME.name, price: LIFETIME.price })}</p>
            <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{t("page.lifetimeBody")}</p>
          </div>
          <Button variant="secondary" className="shrink-0" loading={loading === "lifetime"} onClick={() => checkout("lifetime")}>
            {t("page.getLifetime")}
          </Button>
        </Card>
      )}
      <p className="mx-auto mt-10 max-w-xl text-balance text-center text-sm leading-relaxed text-muted">
        {t("page.footer")}
      </p>
    </Page>
  );
}

/** The Hevini member perk, explained in one place. */
function HeviniPerk({ closed }: { closed: boolean }) {
  const { t } = useTranslation("pricing");
  const m = HEVINI_PERK.member;
  const n = ordersToCover(PLANS.pro.annualCents);
  const ord = (c: number) => t("common.ordinal", { count: c, ordinal: true });
  const unlock = t("perk.unlock", { amount: m.amount, pro: ord(perkPaymentsNeeded("pro")), club: ord(perkPaymentsNeeded("club")) });
  return (
    <section id="hevini-perk" aria-labelledby="hevini-perk-title" className="mt-6 rounded-3xl bg-surface">
      <div className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[0.9375rem] text-muted">{t("hevini.eyebrow")}</p>
          {closed && <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[0.8125rem] font-medium">{t("hevini.opens")}</span>}
        </div>
        <h2 id="hevini-perk-title" className="display mt-2 text-[1.75rem] leading-[1.12] sm:text-4xl">
          {t("hevini.title", { amount: m.amount, min: m.minOrder })}
        </h2>
        <p className="mt-3 max-w-2xl text-[0.9375rem] leading-normal text-muted">
          {t("hevini.intro", { orders: t(`hevini.number.${n}`, { defaultValue: String(n) }) })}
        </p>
        <ul className="mt-6 grid gap-x-8 text-[0.9375rem] leading-snug max-sm:divide-y max-sm:divide-line sm:grid-cols-3">
          <li className="py-4">
            <Tag className="mb-2 size-5" strokeWidth={1.75} aria-hidden />
            <p className="font-semibold">{t("hevini.everyTitle")}</p>
            <p className="mt-1 text-muted">{t("hevini.everyBody", { min: m.minOrder, uses: m.usesPerCode })}</p>
          </li>
          <li className="py-4">
            <Check className="mb-2 size-5" strokeWidth={1.75} aria-hidden />
            <p className="font-semibold">{t("hevini.whenTitle")}</p>
            <p className="mt-1 text-muted">{unlock}</p>
          </li>
          <li className="py-4">
            <RefreshCw className="mb-2 size-5" strokeWidth={1.75} aria-hidden />
            <p className="font-semibold">{t("hevini.whileTitle")}</p>
            <p className="mt-1 text-muted">{t("hevini.whileBody", { welcome: welcomeShort(t) })}</p>
          </li>
        </ul>
        <p className="mt-4 flex items-start gap-2 text-[0.9375rem] leading-snug">
          <ShieldCheck className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          <span>
            {t("hevini.promise")}{" "}
            <Link href="/how-we-rank" className="font-semibold underline underline-offset-2">
              {t("hevini.rankLink")}
            </Link>
          </span>
        </p>
      </div>
    </section>
  );
}
