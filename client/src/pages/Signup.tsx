import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Check, UserRound, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useRefreshMe } from "@/hooks/use-me";
import { AuthShell, PasswordInput, safeNext } from "./Login";
import { cn } from "@/lib/utils";
import { signupSourceForRequest } from "@/lib/signup-source";

export default function Signup() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const refreshMe = useRefreshMe();
  const asked = safeNext(search, "/bag");
  const forShop = /^\/shop(\/|\?|$)/.test(asked);
  // "I string rackets" sends them straight on to open their shop (keeping an invite link if they came from one).
  const [role, setRole] = React.useState<"player" | "stringer">(() => (forShop || new URLSearchParams(search).get("as") === "stringer" ? "stringer" : "player"));
  const next = role === "stringer" ? (forShop ? asked : "/shop/new") : forShop ? "/bag" : asked;
  const [v, setV] = React.useState({ firstName: "", lastName: "", email: "", password: "" });
  const [emailMarketing, setEmailMarketing] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const longEnough = v.password.length >= 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!longEnough) return setError("Use at least 8 characters for your password.");
    setLoading(true);
    try {
      // Coming from "list your shop" or the brand portal picks the right welcome emails.
      const intent = role === "stringer" ? "stringer" : /^\/brand(\/|\?|$)/.test(next) ? "brand" : "player";
      const me = await api<Me>("POST", "/api/auth/signup", { ...v, emailMarketing, intent, signupSource: signupSourceForRequest() });
      await refreshMe(me);
      navigate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create your account.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={role === "stringer" ? "Open your shop" : "Join 10IS"}
      subtitle={
        role === "stringer"
          ? "Step 1 of 2: your account. Next, your shop's name, prices and turnaround."
          : "Free forever for up to 3 rackets. Restring reminders included."
      }
      footer={
        <>
          Already have an account?{" "}
          <Link href={`/login${next !== "/bag" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-ink underline-offset-4 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div role="radiogroup" aria-label="I'm joining as" className="grid grid-cols-2 gap-2">
          {(
            [
              { value: "player", label: "I play tennis", icon: UserRound },
              { value: "stringer", label: "I string rackets", icon: Wrench },
            ] as const
          ).map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={role === o.value}
              onClick={() => setRole(o.value)}
              className={cn(
                "flex min-h-14 items-center justify-center gap-2 rounded-2xl px-3 text-sm font-semibold transition-all duration-200 ease-spring",
                role === o.value ? "bg-ink text-bg shadow-card" : "bg-surface-2 text-muted hover:text-ink",
              )}
            >
              <o.icon className="size-4 shrink-0" /> {o.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First name">
            <Input autoComplete="given-name" value={v.firstName} onChange={set("firstName")} required autoFocus />
          </Field>
          <Field label="Last name">
            <Input autoComplete="family-name" value={v.lastName} onChange={set("lastName")} required />
          </Field>
        </div>
        <Field label="Email">
          <Input type="email" inputMode="email" autoComplete="email" value={v.email} onChange={set("email")} placeholder="you@example.com" required />
        </Field>
        <Field
          label="Password"
          hint={
            <span className={cn("inline-flex items-center gap-1", longEnough && "text-grass")}>
              <Check className="size-3.5" /> At least 8 characters
            </span>
          }
        >
          <PasswordInput autoComplete="new-password" value={v.password} onChange={set("password")} required minLength={8} />
        </Field>
        <label className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={emailMarketing}
            onChange={(e) => setEmailMarketing(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 rounded accent-grass"
          />
          <span className="text-muted">
            {role === "stringer"
              ? "Email me tips for getting bookings, a weekly summary of my shop and member offers. Unsubscribe in one tap."
              : "Email me setup tips, a weekly string check and member offers, like a hevini.com welcome code. Unsubscribe in one tap."}
          </span>
        </label>
        {error && (
          <p className="rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {role === "stringer" ? "Next: your shop" : "Create account"}
        </Button>
        <p className="text-center text-xs text-muted">
          By joining you agree to our <Link href="/terms" className="underline">Terms</Link> and{" "}
          <Link href="/privacy" className="underline">Privacy Policy</Link>.
        </p>
      </form>
    </AuthShell>
  );
}
