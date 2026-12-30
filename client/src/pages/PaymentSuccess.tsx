import * as React from "react";
import { Link, useSearch } from "wouter";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useRefreshMe } from "@/hooks/use-me";
import { PLANS } from "@shared/tiers";
import type { PerkView } from "@shared/perk";
import { HeviniCard } from "@/components/HeviniCard";
import { WaitDots } from "@/components/DotRing";
import { ShimmerText, SuccessCheck } from "@/components/motion";
import { Ticks } from "@/components/ui/rows";

type State = { status: "loading" } | { status: "ok"; tier: "pro" | "club"; perk: PerkView | null } | { status: "error"; message: string };

export default function PaymentSuccess() {
  const search = useSearch();
  const refreshMe = useRefreshMe();
  const [state, setState] = React.useState<State>({ status: "loading" });
  const ran = React.useRef(false);

  React.useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const sessionId = new URLSearchParams(search).get("session_id");
    if (!sessionId) return setState({ status: "error", message: "We couldn't find your payment details." });
    api<{ tier: "pro" | "club"; user: Me; perk: PerkView | null }>("POST", "/api/checkout/verify", { session_id: sessionId })
      .then(async (res) => {
        await refreshMe(res.user);
        setState({ status: "ok", tier: res.tier, perk: res.perk });
      })
      .catch((err) => setState({ status: "error", message: err instanceof Error ? err.message : "Verification failed." }));
  }, [search, refreshMe]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-4 py-12 text-center">
      {state.status === "loading" && (
        <>
          <WaitDots />
          <p className="mt-6 text-[1.0625rem]" role="status">
            <ShimmerText>Confirming your payment…</ShimmerText>
          </p>
        </>
      )}
      {state.status === "error" && (
        <>
          <span aria-hidden className="relative grid size-[4.5rem] place-items-center rounded-full border-[1.5px] border-ink before:absolute before:inset-1 before:rounded-full before:border before:border-ink/30">
            <X className="size-6" />
          </span>
          <h1 className="display mt-6 text-[2.125rem] leading-[1.1]">Something didn't land</h1>
          <p className="mt-3 text-[1.0625rem] leading-snug text-muted">{state.message} If you were charged, your plan will still activate within a few minutes. If it doesn't, contact us and we'll fix it.</p>
          <div className="mt-8 flex gap-3">
            <Button asChild variant="secondary"><Link href="/account?tab=plan">Check my plan</Link></Button>
            <Button asChild><Link href="/pricing">Back to pricing</Link></Button>
          </div>
        </>
      )}
      {state.status === "ok" && (
        <>
          <SuccessCheck />
          <p className="mt-8 text-[1.0625rem] text-muted">Game, set, upgraded</p>
          <h1 className="display mt-1 text-[2.125rem] leading-[1.1] sm:text-5xl">Welcome to {PLANS[state.tier].name}</h1>
          {state.perk && <HeviniCard perk={state.perk} className="mt-8 w-full text-left" />}
          <div className="mt-8 w-full text-left">
            <Ticks items={PLANS[state.tier].features} />
          </div>
          <Button asChild size="lg" className="mt-10 w-full">
            <Link href="/bag">Open my bag</Link>
          </Button>
          {state.perk && state.perk.state !== "live" && (
            <Link href="/account?tab=plan" className="mt-2 inline-flex min-h-11 items-center text-sm text-muted underline underline-offset-2">
              Your Hevini code will also be in Account, under Plan &amp; billing
            </Link>
          )}
        </>
      )}
    </div>
  );
}
