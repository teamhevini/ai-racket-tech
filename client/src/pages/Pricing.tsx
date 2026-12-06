import * as React from "react";
import { Link, useLocation } from "wouter";
import { Check, RefreshCw, ShieldCheck, Tag } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Badge, Card, PageHeader } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { useMe } from "@/hooks/use-me";
import {
  PLANS,
  LIFETIME,
  lifetimeOnSale,
  planPrice,
  FREE_RACKET_LIMIT,
  FREE_HISTORY_LIMIT,
  FREE_STRINGER_RESULTS,
  HEVINI_PERK,
  MEMBER_PERK_SHORT,
  MEMBER_UNLOCK_NOTE,
  WELCOME_PERK_SHORT,
  type BillingInterval,
} from "@shared/tiers";
import { Segmented } from "@/components/ui/surface";
import { cn } from "@/lib/utils";

type PlanId = "free" | "pro" | "club";

const FREE_FEATURES = [
  `Up to ${FREE_RACKET_LIMIT} rackets in your bag`,
  "Restring reminders & calendar export",
  "AI string recommendations",
  `Latest ${FREE_HISTORY_LIMIT} restrings per racket`,
  `Top ${FREE_STRINGER_RESULTS} stringers near you`,
  `One-time welcome code: ${WELCOME_PERK_SHORT}`,
];

/** The Hevini lines get their own look in the feature lists: it's the part of Pro that pays for itself. */
const isPerk = (f: string) => f === MEMBER_PERK_SHORT || f.startsWith("One-time welcome code");

const NUMBER_WORDS: Record<number, string> = { 1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five" };

/** How many $100+ hevini.com orders a year cover a plan. */
const ordersToCover = (cents: number) => Math.ceil(cents / (HEVINI_PERK.member.amount * 100));

export default function Pricing() {
  const { me, signedIn } = useMe();
  const [, navigate] = useLocation();
  const [loading, setLoading] = React.useState<PlanId | "lifetime" | null>(null);
  const [interval, setInterval] = React.useState<BillingInterval>("year");
  const tier = signedIn ? me.tier : null;
  const hevini = useQuery<{ open: boolean }>({ queryKey: ["/api/hevini"] });
  const heviniClosed = hevini.data?.open === false;

  async function checkout(plan: "pro" | "club" | "lifetime") {
    if (!signedIn) return navigate(`/signup?next=${encodeURIComponent("/pricing")}`);
    setLoading(plan);
    try {
      const { url } = await api<{ url: string }>("POST", `/api/checkout/${plan}${plan === "lifetime" ? "" : `?interval=${interval}`}`);
      window.location.href = url;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't start checkout.");
      setLoading(null);
    }
  }

  const plans: Array<{ id: PlanId; name: string; price: string; cadence: string; features: readonly string[]; pitch: string }> = [
    { id: "free", name: "Free", price: "$0", cadence: "forever", features: FREE_FEATURES, pitch: `For up to ${FREE_RACKET_LIMIT} rackets, with reminders for each.` },
    { id: "pro", ...PLANS.pro, price: planPrice("pro", interval).label, cadence: planPrice("pro", interval).cadence, pitch: interval === "year" ? "About $4 a month for unlimited rackets, full restring history and no sponsored placements." : "Unlimited rackets, full restring history and no sponsored placements." },
    { id: "club", ...PLANS.club, price: planPrice("club", interval).label, cadence: planPrice("club", interval).cadence, pitch: "Everything in Pro, plus live chat with the AI racket technician." },
  ];

  const isCurrent = (id: PlanId) => tier === id;
  const covered = (id: PlanId) => tier === "club" ? id !== "club" : tier === "pro" ? id === "free" : false;

  return (
    <Page>
      <PageHeader
        eyebrow="Pricing"
        title={<>Simple plans, <em className="italic text-brand">no tiebreaks.</em></>}
        description={`Start free and upgrade when you have more than ${FREE_RACKET_LIMIT} rackets. Reminders work on every plan.`}
      />
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <Segmented
          label="Billing"
          value={interval}
          onChange={setInterval}
          options={[
            { value: "year", label: "Yearly" },
            { value: "month", label: "Monthly" },
          ]}
        />
        <span className="rounded-full bg-grass-soft px-3 py-1 text-xs font-semibold text-grass">Yearly saves up to 42%</span>
        <a href="#hevini-perk" className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand">
          <Tag className="size-3.5" aria-hidden /> Pro and Club: {MEMBER_PERK_SHORT}
        </a>
      </div>
      <div className="grid items-stretch gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const featured = p.id === "pro";
          return (
            <Card
              key={p.id}
              className={cn(
                "relative flex flex-col p-6",
                featured && "bg-ink text-bg ring-ink md:-my-3 md:py-9",
              )}
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{p.name}</h2>
                {isCurrent(p.id) ? (
                  <Badge tone="grass">Your plan</Badge>
                ) : featured ? (
                  <Badge tone="ball">Our pick</Badge>
                ) : null}
              </div>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="display text-6xl">{p.price}</span>
                <span className={cn("text-sm", featured ? "text-bg/60" : "text-muted")}>{p.cadence}</span>
              </p>
              <p className={cn("mt-2 text-sm", featured ? "text-bg/70" : "text-muted")}>{p.pitch}</p>
              <ul className="mt-6 flex-1 space-y-3">
                {p.features.map((f) =>
                  isPerk(f) ? (
                    <li
                      key={f}
                      className={cn(
                        "-mx-2 flex gap-3 rounded-xl px-2 py-1.5 text-sm font-semibold",
                        featured ? "bg-ball text-ball-ink" : f === MEMBER_PERK_SHORT ? "bg-brand-soft text-brand" : "text-ink",
                      )}
                    >
                      <Tag className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>
                        {f === MEMBER_PERK_SHORT ? <>Hevini member price: {f}</> : f}
                      </span>
                    </li>
                  ) : (
                    <li key={f} className="flex gap-3 text-sm">
                      <Check className={cn("mt-0.5 size-4 shrink-0", featured ? "text-ball" : "text-grass")} />
                      {f}
                    </li>
                  ),
                )}
              </ul>
              <div className="mt-8">
                {p.id === "free" ? (
                  signedIn ? (
                    <Button asChild variant="outline" className={cn("w-full", featured && "border-bg/30 text-bg")}>
                      <Link href="/bag">{isCurrent("free") ? "Go to my bag" : "Included"}</Link>
                    </Button>
                  ) : (
                    <Button asChild variant="outline" className="w-full">
                      <Link href="/signup">Join free</Link>
                    </Button>
                  )
                ) : isCurrent(p.id) || covered(p.id) ? (
                  <Button disabled variant={featured ? "ball" : "secondary"} className="w-full">
                    {isCurrent(p.id) ? "Current plan" : "Included in your plan"}
                  </Button>
                ) : (
                  <Button
                    variant={featured ? "ball" : "primary"}
                    className="w-full"
                    size="lg"
                    loading={loading === p.id}
                    onClick={() => checkout(p.id as "pro" | "club")}
                  >
                    {signedIn ? `Get ${p.name}` : `Sign up for ${p.name}`}
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <HeviniPerk closed={heviniClosed} />

      {tier !== "pro" && tier !== "club" && lifetimeOnSale() && (
        <Card className="mt-6 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold">{LIFETIME.name} · {LIFETIME.price} once</p>
            <p className="mt-1 text-sm text-muted">Founder pricing: everything in Pro, Hevini member price included, for good. Available until January 31, 2027.</p>
          </div>
          <Button variant="outline" loading={loading === "lifetime"} onClick={() => checkout("lifetime")}>
            Get lifetime
          </Button>
        </Card>
      )}
      <p className="mt-10 text-center text-sm text-muted">
        Secure checkout by Stripe. Cancel any time from your account; you keep access until the period ends. Bought Pro before? It's yours for good.
      </p>
    </Page>
  );
}

/** The Hevini member perk, explained in one place. */
function HeviniPerk({ closed }: { closed: boolean }) {
  const m = HEVINI_PERK.member;
  return (
    <section id="hevini-perk" aria-labelledby="hevini-perk-title" className="mt-6 scroll-mt-24 overflow-hidden rounded-3xl bg-brand text-white">
      <div className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <p className="eyebrow text-white/80">Hevini member price</p>
          {closed && <span className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold">Starts when hevini.com opens</span>}
        </div>
        <h2 id="hevini-perk-title" className="display mt-2 text-4xl leading-tight sm:text-5xl">
          ${m.amount} off every Hevini order of ${m.minOrder}+.
        </h2>
        <p className="mt-3 max-w-2xl text-white/85">
          10IS is made by Hevini Sporting, which sells tennis clothing and rackets at hevini.com. Pro and Club members get their own code for
          as long as they're members. {NUMBER_WORDS[ordersToCover(PLANS.pro.annualCents)] ?? ordersToCover(PLANS.pro.annualCents)} orders a year and yearly Pro has paid for itself.
        </p>
        <ul className="mt-6 grid gap-3 text-sm sm:grid-cols-3">
          <li className="rounded-2xl bg-white/10 p-4">
            <Tag className="mb-2 size-5" aria-hidden />
            <p className="font-semibold">Every order, not just the first</p>
            <p className="mt-1 text-white/75">Your code works on any order of ${m.minOrder} or more, up to {m.usesPerCode} a year. One code per member, yours alone.</p>
          </li>
          <li className="rounded-2xl bg-white/10 p-4">
            <Check className="mb-2 size-5" aria-hidden />
            <p className="font-semibold">When it starts</p>
            <p className="mt-1 text-white/75">{MEMBER_UNLOCK_NOTE}</p>
          </li>
          <li className="rounded-2xl bg-white/10 p-4">
            <RefreshCw className="mb-2 size-5" aria-hidden />
            <p className="font-semibold">While you're a member</p>
            <p className="mt-1 text-white/75">If your plan ends, the code stops working. Come back and you get a fresh one. Free accounts get {WELCOME_PERK_SHORT}, once.</p>
          </li>
        </ul>
        <p className="mt-6 flex items-start gap-2 text-sm text-white/85">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            The perk never touches your recommendations: Hevini gets no better spot in your string pick or where-to-buy list, and if it appears
            there it's labelled as our own shop.{" "}
            <Link href="/how-we-rank" className="font-semibold underline underline-offset-2">
              How we rank
            </Link>
          </span>
        </p>
      </div>
    </section>
  );
}
