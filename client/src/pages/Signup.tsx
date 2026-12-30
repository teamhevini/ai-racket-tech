import * as React from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Check, UserRound, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Shake } from "@/components/motion";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";
import { useRefreshMe } from "@/hooks/use-me";
import { AuthShell, PasswordInput } from "./Login";
import { safeNext } from "@/lib/safe-next";
import { cn } from "@/lib/utils";
import { LIFETIME, PLANS } from "@shared/tiers";
import { readBuy } from "@/features/plans";
import { signupSourceForRequest } from "@/lib/signup-source";
import { Trans, useTranslation } from "react-i18next";
import { CountrySelect } from "@/components/intl/CountrySelect";
import { useCountry } from "@/hooks/use-country";
import { useMarketingConsent } from "@/hooks/use-marketing-consent";
import { currentLocale } from "@/i18n";

export default function Signup() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const refreshMe = useRefreshMe();
  const asked = safeNext(search, "/bag");
  // What they were doing when they were asked to join, so the page can say what happens next.
  const buy = asked.startsWith("/pricing?") ? readBuy(asked.slice(asked.indexOf("?"))) : null;
  const saving = asked.startsWith("/recommendation/");
  const forShop = /^\/shop(\/|\?|$)/.test(asked);
  // "I string rackets" sends them straight on to open their shop (keeping an invite link if they came from one).
  const [role, setRole] = React.useState<"player" | "stringer">(() => (forShop || new URLSearchParams(search).get("as") === "stringer" ? "stringer" : "player"));
  const next = role === "stringer" ? (forShop ? asked : "/shop/new") : forShop ? "/bag" : asked;
  const [v, setV] = React.useState({ firstName: "", lastName: "", email: "", password: "" });
  const { t } = useTranslation("auth");
  const { country: guessed } = useCountry();
  const [country, setCountry] = React.useState(guessed);
  const [emailMarketing, setEmailMarketing] = useMarketingConsent(country);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const longEnough = v.password.length >= 8;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (role === "stringer" && (!v.firstName.trim() || !v.lastName.trim())) return setError(t("signup.needName"));
    if (!longEnough) return setError(t("signup.tooShort"));
    setLoading(true);
    try {
      // Coming from "list your shop" or the brand portal picks the right welcome emails.
      const intent = role === "stringer" ? "stringer" : /^\/brand(\/|\?|$)/.test(next) ? "brand" : "player";
      const me = await api<Me>("POST", "/api/auth/signup", { ...v, lastName: role === "stringer" ? v.lastName : undefined, emailMarketing, intent, country, locale: currentLocale(), signupSource: signupSourceForRequest() });
      try {
        localStorage.setItem("10is-country", country);
      } catch {
        /* private mode */
      }
      await refreshMe(me);
      // A new player's bag is empty, so the first racket is what they came to add.
      navigate(next === "/bag" ? "/bag?add=1" : next, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("signup.failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={role === "stringer" ? t("signup.titleStringer") : buy ? t("signup.titleBuy") : saving ? t("signup.titleSave") : t("signup.titlePlayer")}
      subtitle={role === "stringer" ? t("signup.subtitleStringer") : buy ? t("signup.subtitleBuy", { plan: buy.plan === "lifetime" ? LIFETIME.name : PLANS[buy.plan].name }) : saving ? t("signup.subtitleSave") : t("signup.subtitlePlayer")}
      footer={
        <>
          {t("signup.have")}{" "}
          <Link href={`/login${next !== "/bag" ? `?next=${encodeURIComponent(next)}` : ""}`} className="inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline">
            {t("signup.logIn")}
          </Link>
        </>
      }
    >
      <Shake when={error}>
        <form onSubmit={submit} className="space-y-5" noValidate>
          {!buy && !saving && <div role="radiogroup" aria-label={t("signup.joiningAs")} className="grid grid-cols-2 gap-2">
            {(
              [
                { value: "player", label: t("signup.player"), icon: UserRound },
                { value: "stringer", label: t("signup.stringer"), icon: Wrench },
              ] as const
            ).map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={role === o.value}
                onClick={() => setRole(o.value)}
                className={cn(
                  "flex min-h-14 items-center justify-center gap-2 rounded-2xl px-3 text-[0.9375rem] font-semibold transition-all duration-200 ease-spring",
                  role === o.value ? "bg-ink text-bg" : "bg-surface text-muted hover:text-ink",
                )}
              >
                <o.icon className="size-4 shrink-0" /> {o.label}
              </button>
            ))}
          </div>}
          {/* A player's first name is enough, also for a shop they book. Customers see a stringer's full name. */}
          <div className={cn("grid gap-3", role === "stringer" && "grid-cols-2")}>
            <Field label={t("field.firstName")}>
              <Input autoComplete="given-name" value={v.firstName} onChange={set("firstName")} required autoFocus />
            </Field>
            {role === "stringer" && (
              <Field label={t("field.lastName")}>
                <Input autoComplete="family-name" value={v.lastName} onChange={set("lastName")} required />
              </Field>
            )}
          </div>
          <Field label={t("field.email")}>
            <Input type="email" inputMode="email" autoComplete="email" value={v.email} onChange={set("email")} placeholder={t("field.emailPlaceholder")} required />
          </Field>
          <Field
            label={t("field.password")}
            hint={
              <span className={cn("inline-flex items-center gap-1 transition-colors", longEnough && "font-medium text-ink")}>
                <Check className="size-3.5" /> {t("field.minLength")}
              </span>
            }
          >
            <PasswordInput autoComplete="new-password" value={v.password} onChange={set("password")} required minLength={8} />
          </Field>
          <Field label={t("field.country")} hint={t("signup.countryHint")}>
            <CountrySelect value={country} onChange={setCountry} />
          </Field>
          <Checkbox checked={emailMarketing} onCheckedChange={setEmailMarketing} className="text-muted">
            {role === "stringer" ? t("signup.marketingStringer") : t("signup.marketingPlayer")}
          </Checkbox>
          {error && (
            <p className="text-[0.9375rem] leading-snug text-danger" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            {role === "stringer" ? t("signup.submitStringer") : buy ? t("signup.submitBuy") : t("signup.submitPlayer")}
          </Button>
          <p className="text-center text-xs leading-relaxed text-muted">
            <Trans t={t} i18nKey="signup.agree" components={{ terms: <Link href="/terms" className="underline" />, privacy: <Link href="/privacy" className="underline" /> }} />
          </p>
        </form>
      </Shake>
    </AuthShell>
  );
}
