import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, BarChart3, Clock } from "lucide-react";
import { BRAND_PLANS } from "@shared/tiers";
import { Page } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { OpenArrow } from "@/components/motion";
import { EmptyState, Skeleton } from "@/components/ui/surface";
import { useMe } from "@/hooks/use-me";
import { CatalogueTab } from "@/features/brand/Catalogue";
import { OffersTab } from "@/features/brand/Offers";
import { OverviewTab } from "@/features/brand/Overview";
import { PlanTab, useVerifyCheckout } from "@/features/brand/Plan";
import { SamplesTab } from "@/features/brand/Samples";
import { SponsoredTab } from "@/features/brand/Sponsored";
import { AccentDot, brandMeKey, errMsg, KIND_LABEL, PillTabs, type BrandJson, type BrandMeResponse } from "@/features/brand/shared";

type TabId = "overview" | "catalogue" | "sponsored" | "samples" | "offers" | "plan";

const TABS: Record<BrandJson["kind"], ReadonlyArray<{ id: TabId; label: string }>> = {
  string: [
    { id: "overview", label: "Overview" },
    { id: "catalogue", label: "Catalog" },
    { id: "sponsored", label: "Sponsored" },
    { id: "samples", label: "Samples" },
    { id: "plan", label: "Plan" },
  ],
  racket: [
    { id: "overview", label: "Overview" },
    { id: "plan", label: "Plan" },
  ],
  retailer: [
    { id: "offers", label: "Offers" },
    { id: "overview", label: "Overview" },
    { id: "plan", label: "Plan" },
  ],
};

export default function BrandPortal() {
  const { signedIn, loading } = useMe();
  const [, navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const sessionId = params.get("session_id");
  const q = useQuery<BrandMeResponse>({ queryKey: brandMeKey, enabled: signedIn });
  useVerifyCheckout(signedIn ? sessionId : null);

  React.useEffect(() => {
    if (!loading && !signedIn) navigate("/login?next=/brand", { replace: true });
  }, [loading, signedIn, navigate]);

  if (loading || !signedIn || q.isLoading) {
    return (
      <Page>
        <Skeleton className="mb-3 h-4 w-32" />
        <Skeleton className="h-10 w-2/3 max-w-xs" />
        <Skeleton className="mb-8 mt-6 h-11 w-full max-w-md rounded-full" />
        <Skeleton className="h-40 max-w-4xl lg:h-20" />
        <Skeleton className="mt-10 h-72 rounded-3xl" />
      </Page>
    );
  }

  if (q.isError || !q.data) {
    return (
      <Page narrow>
        <EmptyState title="Couldn't load your brand" body={errMsg(q.error)} action={<Button onClick={() => q.refetch()}>Try again</Button>} />
      </Page>
    );
  }

  const brand = q.data.brand;
  if (!brand) {
    return (
      <Page narrow>
        <EmptyState
          className="mt-6"
          icon={<BarChart3 />}
          title="10IS for Business"
          body="String companies, racket brands and retailers: manage your catalog, reach players your products genuinely fit, and see honest, aggregated demand."
          action={
            <Button asChild size="lg">
              <Link href="/brand/new">Set up your brand</Link>
            </Button>
          }
        />
      </Page>
    );
  }

  const tabs = TABS[brand.kind];
  const raw = params.get("tab") as TabId | null;
  const tab: TabId = tabs.some((t) => t.id === raw) ? (raw as TabId) : tabs[0].id;
  const setTab = (id: TabId) => navigate(`/brand?tab=${id}`, { replace: true });
  const strings = q.data.strings ?? [];

  return (
    <Page>
      <header className="mb-4 sm:mb-6">
        <p className="flex items-center gap-2 text-[0.9375rem] text-muted">
          <AccentDot color={brand.accent} />
          {KIND_LABEL[brand.kind]}
        </p>
        <h1 className="display mt-1 text-[2.125rem] leading-[1.1] sm:text-5xl">{brand.name}</h1>
        {brand.tagline && <p className="mt-2 hidden max-w-xl text-[1.0625rem] leading-snug text-muted sm:block">{brand.tagline}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-5 text-[0.9375rem]">
          <span className="text-muted">{BRAND_PLANS[brand.plan].name}</span>
          {brand.claimed ? (
            <span className="inline-flex items-center gap-1.5 text-muted">
              <BadgeCheck className="size-[1.125rem]" strokeWidth={1.75} aria-hidden /> Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-medium" title="We'll confirm you represent the company. Email partners@10is.app to speed it up.">
              <Clock className="size-[1.125rem]" strokeWidth={1.75} aria-hidden /> Unverified
            </span>
          )}
          <Link href={`/brands/${brand.slug}`} className="inline-flex min-h-11 items-center gap-1 font-medium">
            Public page <OpenArrow />
          </Link>
        </div>
      </header>

      <PillTabs tabs={tabs} value={tab} onChange={setTab} label="Brand portal sections" />

      <div role="tabpanel" className="reveal" key={tab}>
        {tab === "overview" && <OverviewTab brand={brand} />}
        {tab === "catalogue" && <CatalogueTab strings={strings} />}
        {tab === "sponsored" && <SponsoredTab brand={brand} strings={strings} />}
        {tab === "samples" && <SamplesTab strings={strings} />}
        {tab === "offers" && <OffersTab brand={brand} />}
        {tab === "plan" && <PlanTab brand={brand} />}
      </div>
    </Page>
  );
}
