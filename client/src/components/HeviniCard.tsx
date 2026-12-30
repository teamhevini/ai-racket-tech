import * as React from "react";
import { Link } from "wouter";
import { Check, Copy, ExternalLink, Tag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/surface";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { HEVINI_PERK, MEMBER_PERK_SHORT, WELCOME_PERK_SHORT } from "@shared/tiers";
import type { PerkView } from "@shared/perk";

/**
 * The Hevini member perk on the account page and after upgrading: the member's code and
 * whether it works right now. Free members see what Pro would get them, plus their welcome code.
 */
export function HeviniCard({ perk, className }: { perk: PerkView; className?: string }) {
  const m = HEVINI_PERK.member;
  if (!perk.member) {
    return (
      <Card className={cn("p-5 sm:p-6", className)}>
        <div className="flex items-center gap-2">
          <Tag className="size-4 text-muted" strokeWidth={1.75} aria-hidden />
          <p className="eyebrow">Hevini member price</p>
        </div>
        <p className="mt-2 text-[1.0625rem] font-semibold leading-snug">{perk.ended ? "Your member code ended with your plan." : `Pro and Club members get ${MEMBER_PERK_SHORT}.`}</p>
        <p className="mt-1 text-[0.9375rem] leading-snug text-muted">
          {perk.ended
            ? `Rejoin Pro or Club and you get a fresh code: ${MEMBER_PERK_SHORT}, for as long as you're a member.`
            : "Tennis clothing and rackets from Hevini Sporting, the team that makes 10IS, for as long as you're a member."}
        </p>
        {perk.welcome && (
          <div className="mt-5 border-t border-line pt-4">
            <p className="text-[0.9375rem] leading-snug">
              Your one-time welcome code, if you haven't used it yet: <strong>{WELCOME_PERK_SHORT}</strong>
            </p>
            <CodeRow code={perk.welcome.code} href={perk.welcome.href} />
          </div>
        )}
        <Button asChild variant="secondary" className="mt-4">
          <Link href="/pricing">{perk.ended ? "Rejoin" : "See Pro"}</Link>
        </Button>
      </Card>
    );
  }

  const status: Record<PerkView["state"], { badge: string; body: string }> = {
    live: { badge: "Active", body: `Works on every hevini.com order of $${m.minOrder} or more while you're a member. It's yours alone, so please don't share it.` },
    "setting-up": { badge: "Setting up", body: "We're adding your code to hevini.com. It usually takes under a minute, and we'll email it to you too." },
    unlocks: {
      badge: "Not yet",
      body: perk.unlocksAt
        ? `Monthly plans unlock it once they've paid $${m.amount}. Yours switches on ${formatDate(perk.unlocksAt)}, and we'll email your code that day.`
        : "We're checking your billing details with our payment provider. It switches on within a few minutes.",
    },
    "store-closed": { badge: "Coming soon", body: "hevini.com isn't open yet. Your code appears here, and in your inbox, the day it opens." },
    delayed: { badge: "Delayed", body: "Your code is taking longer than usual to reach hevini.com. We keep retrying every few minutes, and it'll appear here, and in your inbox, as soon as it works." },
    "payment-issue": { badge: "Paused", body: "Your last 10IS payment didn't go through, so your code is paused. Update your card under Manage billing and it switches back on." },
    none: { badge: "", body: "" },
  };
  const s = status[perk.state];
  const live = perk.state === "live";
  return (
    <Card className={cn("overflow-hidden p-0", className)}>
      <div className="p-5 pb-0 sm:p-6 sm:pb-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Tag className="size-4 text-muted" strokeWidth={1.75} aria-hidden />
            <p className="eyebrow">Hevini member price</p>
          </div>
          <span
            className={cn(
              "inline-flex shrink-0 items-center gap-1 text-sm font-medium",
              live ? "text-ink" : "text-muted",
            )}
          >
            {live && <Check className="size-4" aria-hidden />}
            {s.badge}
          </span>
        </div>
        <p className="display mt-3 text-[1.75rem] leading-[1.1] sm:text-4xl">
          ${m.amount} off every order of ${m.minOrder}+
        </p>
        <p className="mt-1 text-[0.9375rem] leading-snug text-muted">{s.body}</p>
      </div>
      {!live && <div className="h-5 sm:h-6" />}
      {live && perk.code && perk.href && (
        <div className="p-5 sm:p-6">
          <CodeRow code={perk.code} href={perk.href} big />
        </div>
      )}
    </Card>
  );
}

function CodeRow({ code, href, big }: { code: string; href: string; big?: boolean }) {
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy. Press and hold the code instead.");
    }
  }
  return (
    <div className={big ? undefined : "mt-3"}>
      <div className="flex items-stretch gap-2">
        <code
          className={cn(
            "flex min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-surface-2 px-2 py-2.5 text-center font-bold tabular",
            big ? "text-[15px] sm:text-lg" : "text-sm",
          )}
        >
          {code}
        </code>
        <Button variant="secondary" onClick={copy} aria-label="Copy code" className="shrink-0">
          {copied ? <Check className="reveal" /> : <Copy />}
        </Button>
      </div>
      <Button asChild className="mt-3 w-full" variant={big ? "ink" : "secondary"}>
        <a href={href} target="_blank" rel="noopener noreferrer">
          Shop hevini.com with my code <ExternalLink />
        </a>
      </Button>
    </div>
  );
}
